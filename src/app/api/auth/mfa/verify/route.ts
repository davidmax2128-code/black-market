import { NextResponse } from "next/server";
import { z } from "zod";
import { PORTAL_CONFIG, ROLE_TO_DEFAULT_PORTAL } from "@/lib/auth/constants";
import {
  createSecurityAlert,
  recordLoginEvent,
  recordMfaEvent,
} from "@/lib/auth/audit";
import { consumeRecoveryCode } from "@/lib/auth/mfa";
import {
  checkRateLimit,
  getClientMetadata,
  isAllowedOrigin,
  sanitizeRedirectPath,
} from "@/lib/auth/security-utils";
import {
  getAuthContext,
  upgradeActiveSessionToAal2,
} from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const verifySchema = z.object({
  mode: z.enum(["totp", "recovery_code"]).default("totp"),
  code: z.string().min(6).max(32),
  next: z.string().optional(),
});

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
      { error: "TOTP verification is not available for Worker accounts.", code: "WORKER_MFA_DISABLED" },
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
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid six-digit verification code." },
      { status: 400 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);

  // Brute-force lock on MFA verification
  const rateCheck = await checkRateLimit(
    `mfa-verify:${context.userId}`,
    6,
    5 * 60 * 1000
  );
  if (!rateCheck.allowed) {
    const adminClient = createSupabaseAdminClient();
    await createSecurityAlert(adminClient, {
      severity: "HIGH",
      category: "MFA_BRUTE_FORCE_DETECTED",
      message: `Multiple failed MFA attempts for ${context.email} from ${ipAddress}.`,
      targetUserId: context.userId,
    });
    return NextResponse.json(
      {
        error: `Too many failed MFA attempts. Wait ${rateCheck.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const defaultPortal = ROLE_TO_DEFAULT_PORTAL[context.role];
  const fallbackNext = PORTAL_CONFIG[defaultPortal].dashboardPath;
  const safeNext = sanitizeRedirectPath(parsed.data.next, fallbackNext);

  if (parsed.data.mode === "recovery_code") {
    const recoveryResult = await consumeRecoveryCode(adminClient, {
      userId: context.userId,
      rawCode: parsed.data.code,
      ipAddress,
      userAgent,
    });

    if (!recoveryResult.valid) {
      return NextResponse.json(
        { error: recoveryResult.error ?? "Invalid recovery code." },
        { status: 401 }
      );
    }

    // Recovery-code recovery requires a fresh factor before returning to the portal.
    await adminClient
      .from("profiles")
      .update({ require_mfa_reset: true })
      .eq("id", context.userId);

    await recordLoginEvent(adminClient, {
      userId: context.userId,
      email: context.email,
      portal: defaultPortal,
      authMethod: "RECOVERY_CODE",
      success: true,
      aalLevel: context.aal,
      ipAddress,
      userAgent,
    });

    return NextResponse.json({
      ok: true,
      redirectTo: `/auth/mfa/enroll?portal=${context.role === "SUPER_ADMIN" ? context.role : defaultPortal}&reason=recovery_reenroll`,
    });
  }

  // Standard TOTP verification -> upgrades session to AAL2
  const cleanCode = parsed.data.code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return NextResponse.json(
      { error: "Enter the six-digit code from your authenticator application." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data: factorsData, error: factorsError } =
    await supabase.auth.mfa.listFactors();

  const verifiedFactor = (factorsData?.totp ?? []).find(
    (f) => f.status === "verified"
  );

  if (factorsError || !verifiedFactor) {
    return NextResponse.json(
      {
        error: "No verified authenticator factor found. Complete MFA enrollment.",
        code: "MFA_ENROLLMENT_REQUIRED",
      },
      { status: 403 }
    );
  }

  const { data: challengeData, error: challengeError } =
    await supabase.auth.mfa.challenge({
      factorId: verifiedFactor.id,
    });

  if (challengeError || !challengeData) {
    return NextResponse.json(
      { error: "Unable to initiate MFA challenge." },
      { status: 400 }
    );
  }

  await recordMfaEvent(adminClient, {
    userId: context.userId,
    eventType: "CHALLENGE_CREATED",
    factorId: verifiedFactor.id,
    aalLevel: context.aal,
    ipAddress,
    userAgent,
  });

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId: verifiedFactor.id,
    challengeId: challengeData.id,
    code: cleanCode,
  });

  if (verifyError) {
    await Promise.all([
      recordMfaEvent(adminClient, {
        userId: context.userId,
        eventType: "VERIFICATION_FAILED",
        factorId: verifiedFactor.id,
        aalLevel: context.aal,
        ipAddress,
        userAgent,
      }),
      recordLoginEvent(adminClient, {
        userId: context.userId,
        email: context.email,
        portal: defaultPortal,
        authMethod: "TOTP_MFA",
        success: false,
        failureReason: "INVALID_TOTP_CODE",
        aalLevel: context.aal,
        ipAddress,
        userAgent,
      }),
    ]);

    return NextResponse.json(
      { error: "Verification failed. Check the six-digit code and try again." },
      { status: 401 }
    );
  }

  await upgradeActiveSessionToAal2(adminClient, context.userId);

  await Promise.all([
    recordMfaEvent(adminClient, {
      userId: context.userId,
      eventType: "VERIFICATION_SUCCEEDED",
      factorId: verifiedFactor.id,
      aalLevel: "aal2",
      ipAddress,
      userAgent,
    }),
    recordLoginEvent(adminClient, {
      userId: context.userId,
      email: context.email,
      portal: defaultPortal,
      authMethod: "TOTP_MFA",
      success: true,
      aalLevel: "aal2",
      ipAddress,
      userAgent,
    }),
  ]);

  return NextResponse.json({
    ok: true,
    aal: "aal2",
    redirectTo: safeNext,
  });
}
