import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog, recordMfaEvent } from "@/lib/auth/audit";
import { requireApiAuth } from "@/lib/auth/guards";
import { issueRecoveryCodesForUser } from "@/lib/auth/mfa";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import {
  revokeAllUserSessions,
  revokeSingleSession,
} from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const decision = await requireApiAuth();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const { context } = decision;
  const supabase = await createSupabaseServerClient();
  const adminClient = createSupabaseAdminClient();

  const [
    { data: factors },
    { data: sessions },
    { data: mfaEvents },
    { count: unusedRecoveryCount },
    { data: financePasskeys },
  ] =
    await Promise.all([
      supabase.auth.mfa.listFactors(),
      adminClient
        .from("active_sessions")
        .select(
          "id, portal, device_info, ip_address, aal_level, last_active_at, expires_at, revoked_at, created_at"
        )
        .eq("user_id", context.userId)
        .is("revoked_at", null)
        .order("last_active_at", { ascending: false }),
      adminClient
        .from("mfa_security_events")
        .select("id, event_type, aal_level, ip_address, created_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false })
        .limit(20),
      adminClient
        .from("mfa_recovery_codes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", context.userId)
        .is("used_at", null),
      adminClient
        .from("finance_passkeys")
        .select("id, display_name, created_at, last_used_at")
        .eq("user_id", context.userId)
        .order("created_at", { ascending: false }),
    ]);

  return NextResponse.json({
    profile: context.profile,
    role: context.role,
    aal: context.aal,
    isStaff: context.isStaff,
    factors: factors?.totp ?? [],
    financePasskeys: financePasskeys ?? [],
    hasFinancePasskey: context.hasFinancePasskey,
    sessions: sessions ?? [],
    mfaEvents: mfaEvents ?? [],
    remainingRecoveryCodes: unusedRecoveryCount ?? 0,
  });
}

const settingsActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("regenerate_recovery_codes"),
  }),
  z.object({
    action: z.literal("revoke_session"),
    sessionId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("logout_all_devices"),
  }),
  z.object({
    action: z.literal("unenroll_factor"),
    factorId: z.string().min(1),
  }),
]);

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const decision = await requireApiAuth();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = settingsActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid security settings action." },
      { status: 400 }
    );
  }

  const { context } = decision;
  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const adminClient = createSupabaseAdminClient();
  const supabase = await createSupabaseServerClient();

  switch (parsed.data.action) {
    case "regenerate_recovery_codes": {
      if (context.role !== "CUSTOMER" && context.role !== "SUPER_ADMIN") {
        return NextResponse.json(
          {
            error: "Recovery codes are not available for employee accounts.",
            code: "EMPLOYEE_MFA_DISABLED",
          },
          { status: 403 }
        );
      }
      if (context.role === "SUPER_ADMIN" && context.aal !== "aal2") {
        return NextResponse.json(
          { error: "AAL2 MFA verification required." },
          { status: 403 }
        );
      }
      const recoveryCodes = await issueRecoveryCodesForUser(adminClient, {
        userId: context.userId,
        ipAddress,
        userAgent,
      });
      return NextResponse.json({ ok: true, recoveryCodes });
    }

    case "revoke_session": {
      // Ensure user owns the session being revoked
      const { data: ownedSession } = await adminClient
        .from("active_sessions")
        .select("id")
        .eq("id", parsed.data.sessionId)
        .eq("user_id", context.userId)
        .maybeSingle();

      if (!ownedSession) {
        return NextResponse.json(
          { error: "Session not found." },
          { status: 404 }
        );
      }

      await revokeSingleSession(adminClient, {
        sessionId: parsed.data.sessionId,
        actorId: context.userId,
        reason: "USER_REVOKED_SESSION",
      });
      return NextResponse.json({ ok: true });
    }

    case "logout_all_devices": {
      await revokeAllUserSessions(adminClient, {
        userId: context.userId,
        actorId: context.userId,
        reason: "USER_LOGOUT_ALL_DEVICES",
      });
      await supabase.auth.signOut({ scope: "global" });
      return NextResponse.json({ ok: true, signedOut: true });
    }

    case "unenroll_factor": {
      if (context.role === "SUPER_ADMIN") {
        return NextResponse.json(
          {
            error: "Super Admin two-step verification cannot be disabled.",
          },
          { status: 403 }
        );
      }
      if (context.isStaff) {
        return NextResponse.json(
          {
            error: "TOTP management is not available for employee accounts.",
            code: "EMPLOYEE_MFA_DISABLED",
          },
          { status: 403 }
        );
      }

      const { error } = await supabase.auth.mfa.unenroll({
        factorId: parsed.data.factorId,
      });
      if (error) {
        return apiErrorResponse(error, "api/settings/security", 400);
      }

      await adminClient
        .from("profiles")
        .update({ mfa_enabled: false })
        .eq("id", context.userId);

      await Promise.all([
        recordMfaEvent(adminClient, {
          userId: context.userId,
          eventType: "FACTOR_REMOVED",
          factorId: parsed.data.factorId,
          ipAddress,
          userAgent,
        }),
        recordAuditLog(adminClient, {
          actorId: context.userId,
          action: "CUSTOMER_MFA_DISABLED",
          targetAccountId: context.userId,
          ipAddress,
          userAgent,
        }),
      ]);

      return NextResponse.json({ ok: true });
    }
  }
}
