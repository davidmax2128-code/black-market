import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { PORTAL_CONFIG, ROLE_TO_DEFAULT_PORTAL } from "@/lib/auth/constants";
import { recordAuditLog, recordMfaEvent } from "@/lib/auth/audit";
import { issueRecoveryCodesForUser } from "@/lib/auth/mfa";
import {
  checkRateLimit,
  getClientMetadata,
  isAllowedOrigin,
} from "@/lib/auth/security-utils";
import {
  getAuthContext,
  isRecentMfaVerified,
  upgradeActiveSessionToAal2,
} from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const enrollSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("start"),
    friendlyName: z.string().min(2).max(60).optional(),
  }),
  z.object({
    action: z.literal("verify"),
    factorId: z.string().min(1),
    code: z.string().regex(/^\d{6}$/, "Enter a valid six-digit authenticator code."),
  }),
]);

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const { context, invalidReason } = await getAuthContext();
  if (!context) {
    return NextResponse.json(
      { error: "Authentication required.", code: invalidReason ?? "UNAUTHENTICATED" },
      { status: 401 }
    );
  }
  if (context.role === "WORKER" && context.employeeStatus !== "ACTIVE") {
    return NextResponse.json(
      { error: "Worker access is inactive.", code: "EMPLOYEE_INACTIVE" },
      { status: 403 }
    );
  }
  if (context.role === "WORKER") {
    return NextResponse.json(
      { error: "TOTP enrollment is not available for Worker accounts.", code: "WORKER_MFA_DISABLED" },
      { status: 403 }
    );
  }
  if (context.role === "FINANCE") {
    return NextResponse.json(
      { error: "Finance accounts use passkeys instead of TOTP.", code: "FINANCE_PASSKEY_REQUIRED" },
      { status: 403 }
    );
  }
  const body = await request.json().catch(() => null);
  const parsed = enrollSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid MFA enrollment request." },
      { status: 400 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const supabase = await createSupabaseServerClient();
  const adminClient = createSupabaseAdminClient();
  const hasRecentMfaStepUp =
    context.aal === "aal2" && isRecentMfaVerified(context.mfaVerifiedAt);

  if (parsed.data.action === "start") {
    const { data: existingFactors, error: factorsError } =
      await supabase.auth.mfa.listFactors();
    if (factorsError) {
      return apiErrorResponse(
        factorsError,
        "api/auth/mfa/enroll/factor-check",
        503,
        "MFA_FACTOR_CHECK_FAILED"
      );
    }

    const hasVerifiedFactor = (existingFactors?.totp ?? []).some(
      (factor) => factor.status === "verified"
    );
    if (hasVerifiedFactor && !hasRecentMfaStepUp) {
      return NextResponse.json(
        {
          error: "Verify your existing MFA factor before enrolling another one.",
          code: "MFA_STEPUP_REQUIRED",
        },
        { status: 403 }
      );
    }

    // Clean up any stale unverified TOTP factors before enrolling a fresh one
    for (const f of existingFactors?.totp ?? []) {
      if (f.status !== "verified") {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
    }

    const friendlyName =
      parsed.data.friendlyName ??
      `Black Market Authenticator - ${randomUUID().slice(0, 12)}`;

    const { data: enrollData, error: enrollError } =
      await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "Black Market",
        friendlyName,
      });

    if (enrollError || !enrollData) {
      return apiErrorResponse(
        enrollError ?? new Error("TOTP enrollment returned no factor."),
        "api/auth/mfa/enroll",
        400
      );
    }

    const qrDataUrl = await QRCode.toDataURL(enrollData.totp.uri, {
      margin: 2,
      width: 240,
      color: {
        dark: "#070B14",
        light: "#F8FAFC",
      },
    });

    await recordMfaEvent(adminClient, {
      userId: context.userId,
      eventType: "ENROLLMENT_STARTED",
      factorId: enrollData.id,
      aalLevel: context.aal,
      ipAddress,
      userAgent,
    });

    return NextResponse.json({
      factorId: enrollData.id,
      qrCodeDataUrl: qrDataUrl,
      secret: enrollData.totp.secret,
      uri: enrollData.totp.uri,
    });
  }

  // action === "verify"
  if (context.hasVerifiedTotpFactor && !hasRecentMfaStepUp) {
    return NextResponse.json(
      {
        error: "Verify your existing MFA factor before adding another one.",
        code: "MFA_STEPUP_REQUIRED",
      },
      { status: 403 }
    );
  }

  const rateCheck = await checkRateLimit(
    `mfa-enroll:${context.userId}`,
    6,
    5 * 60 * 1000
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: `Too many verification attempts. Wait ${rateCheck.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  const { data: challengeData, error: challengeError } =
    await supabase.auth.mfa.challenge({
      factorId: parsed.data.factorId,
    });

  if (challengeError || !challengeData) {
    return apiErrorResponse(
      challengeError ?? new Error("TOTP challenge returned no data."),
      "api/auth/mfa/enroll",
      400
    );
  }

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId: parsed.data.factorId,
    challengeId: challengeData.id,
    code: parsed.data.code,
  });

  if (verifyError) {
    await recordMfaEvent(adminClient, {
      userId: context.userId,
      eventType: "VERIFICATION_FAILED",
      factorId: parsed.data.factorId,
      aalLevel: context.aal,
      ipAddress,
      userAgent,
      metadata: { stage: "ENROLLMENT" },
    });

    return NextResponse.json(
      { error: "Invalid six-digit verification code. Please check your authenticator app." },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  await adminClient
    .from("profiles")
    .update({
      mfa_enabled: true,
      mfa_enrolled_at: nowIso,
      mfa_verified_at: nowIso,
      require_mfa_reset: false,
    })
    .eq("id", context.userId);

  await upgradeActiveSessionToAal2(adminClient, context.userId);

  const recoveryCodes = await issueRecoveryCodesForUser(adminClient, {
    userId: context.userId,
    ipAddress,
    userAgent,
  });

  await Promise.all([
    recordMfaEvent(adminClient, {
      userId: context.userId,
      eventType: "ENROLLMENT_COMPLETED",
      factorId: parsed.data.factorId,
      aalLevel: "aal2",
      ipAddress,
      userAgent,
    }),
    recordAuditLog(adminClient, {
      actorId: context.userId,
      action: "MFA_TOTP_ENROLLED",
      targetAccountId: context.userId,
      targetResource: "profiles.mfa_enabled",
      newValue: { mfa_enabled: true, aal: "aal2" },
      ipAddress,
      userAgent,
    }),
  ]);

  const defaultPortal = ROLE_TO_DEFAULT_PORTAL[context.role];
  return NextResponse.json({
    ok: true,
    recoveryCodes,
    redirectTo: PORTAL_CONFIG[defaultPortal].dashboardPath,
  });
}
