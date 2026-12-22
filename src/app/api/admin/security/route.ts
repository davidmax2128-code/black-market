import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import { requireApiAuth } from "@/lib/auth/guards";
import {
  createStaffInvitation,
  revokeStaffInvitation,
} from "@/lib/auth/invitations";
import { initiateAdminMfaReset } from "@/lib/auth/mfa";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import {
  revokeAllUserSessions,
  revokeSingleSession,
} from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { StaffRole } from "@/lib/types/auth";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "portal:security",
  });

  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const adminClient = createSupabaseAdminClient();

  const [
    { data: employees },
    { data: sessions },
    { data: loginEvents },
    { data: invitations },
    { data: alerts },
    { data: auditLogs },
    { data: recoveryRequests },
    { data: financePasskeys },
  ] = await Promise.all([
    adminClient
      .from("profiles")
      .select(
        "id, email, full_name, account_status, mfa_enabled, mfa_enrolled_at, require_mfa_reset, require_account_recovery, last_login_at, last_login_portal, user_roles(role), employee_profiles(employee_code, department, job_title, employment_status)"
      )
      .order("created_at", { ascending: false })
      .limit(100),
    adminClient
      .from("active_sessions")
      .select(
        "id, user_id, portal, device_info, ip_address, aal_level, last_active_at, expires_at, revoked_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(100),
    adminClient
      .from("login_events")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    adminClient
      .from("staff_invitations")
      .select(
        "id, email, full_name, assigned_role, department, job_title, workspace_domain_hint, status, expires_at, redeemed_at, revoked_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50),
    adminClient
      .from("security_alerts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    adminClient
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    adminClient
      .from("account_recovery_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
    adminClient
      .from("finance_passkeys")
      .select("user_id")
      .order("created_at", { ascending: false }),
  ]);

  const financePasskeyCounts = new Map<string, number>();
  for (const passkey of financePasskeys ?? []) {
    financePasskeyCounts.set(
      passkey.user_id,
      (financePasskeyCounts.get(passkey.user_id) ?? 0) + 1
    );
  }

  return NextResponse.json({
    employees: (employees ?? []).map((employee) => ({
      ...employee,
      finance_passkey_count: financePasskeyCounts.get(employee.id) ?? 0,
    })),
    sessions: sessions ?? [],
    loginEvents: loginEvents ?? [],
    invitations: invitations ?? [],
    alerts: alerts ?? [],
    auditLogs: auditLogs ?? [],
    recoveryRequests: recoveryRequests ?? [],
  });
}

const securityActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("invite_employee"),
    email: z.string().email(),
    fullName: z.string().trim().min(2).max(100),
    assignedRole: z.enum(["FINANCE", "WORKER", "SUPER_ADMIN"]),
    department: z.string().max(80).optional(),
    jobTitle: z.string().max(80).optional(),
    workspaceDomainHint: z.string().max(80).optional(),
    expiresInHours: z.number().int().min(1).max(168).optional(),
  }),
  z.object({
    action: z.literal("revoke_invitation"),
    invitationId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("assign_role"),
    targetUserId: z.string().uuid(),
    newRole: z.enum([
      "SUPER_ADMIN",
      "FINANCE",
      "WORKER",
      "CUSTOMER",
    ]),
  }),
  z.object({
    action: z.literal("suspend_account"),
    targetUserId: z.string().uuid(),
    reason: z.string().min(3).max(240),
  }),
  z.object({
    action: z.literal("activate_account"),
    targetUserId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("revoke_session"),
    sessionId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("revoke_all_sessions"),
    targetUserId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("reset_employee_mfa"),
    targetUserId: z.string().uuid(),
    reason: z.string().min(5).max(240),
  }),
  z.object({
    action: z.literal("require_account_recovery"),
    targetUserId: z.string().uuid(),
    reason: z.string().min(3).max(240),
  }),
  z.object({
    action: z.literal("resolve_alert"),
    alertId: z.string().uuid(),
  }),
]);

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  // All staff security actions require an active AAL2 Super Admin session.
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "portal:security",
  });

  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = securityActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid security action payload." },
      { status: 400 }
    );
  }

  if (parsed.data.action !== "invite_employee") {
    const stepUpDecision = await requireApiAuth({
      portal: "SUPER_ADMIN",
      requiredPermission: "portal:security",
      requireRecentMfa: true,
    });
    if (!stepUpDecision.allowed) {
      return NextResponse.json(
        { error: stepUpDecision.message, code: stepUpDecision.code },
        { status: stepUpDecision.status }
      );
    }
  }

  const { context } = decision;
  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const adminClient = createSupabaseAdminClient();
  const payload = parsed.data;

  switch (payload.action) {
    case "invite_employee": {
      const result = await createStaffInvitation(adminClient, {
        actorId: context.userId,
        actorRole: context.role as StaffRole,
        email: payload.email,
        fullName: payload.fullName,
        assignedRole: payload.assignedRole,
        department: payload.department,
        jobTitle: payload.jobTitle,
        workspaceDomainHint: payload.workspaceDomainHint,
        expiresInHours: payload.expiresInHours,
        appUrl: new URL(request.url).origin,
        ipAddress,
        userAgent,
      });

      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json(result);
    }

    case "revoke_invitation": {
      const result = await revokeStaffInvitation(adminClient, {
        invitationId: payload.invitationId,
        actorId: context.userId,
        ipAddress,
        userAgent,
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ ok: true });
    }

    case "assign_role": {
      if (payload.targetUserId === context.userId) {
        return NextResponse.json(
          { error: "Super Admin cannot alter their own role." },
          { status: 403 }
        );
      }

      const { data: prevRoleRow } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", payload.targetUserId)
        .maybeSingle();

      await adminClient.from("user_roles").upsert(
        {
          user_id: payload.targetUserId,
          role: payload.newRole,
          assigned_by: context.userId,
          assigned_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );

      // Revoke active sessions so role change takes effect immediately
      await revokeAllUserSessions(adminClient, {
        userId: payload.targetUserId,
        actorId: context.userId,
        reason: "PRIVILEGE_CHANGE_SESSION_REFRESH",
      });

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "USER_ROLE_CHANGED",
        targetAccountId: payload.targetUserId,
        targetResource: "user_roles",
        previousValue: { role: prevRoleRow?.role ?? null },
        newValue: { role: payload.newRole },
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }

    case "suspend_account": {
      if (payload.targetUserId === context.userId) {
        return NextResponse.json(
          { error: "You cannot suspend your own Super Admin account." },
          { status: 400 }
        );
      }

      const { data: targetRoleRow, error: targetRoleError } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", payload.targetUserId)
        .maybeSingle();
      if (targetRoleError) {
        return NextResponse.json(
          { error: "Could not verify the target account role." },
          { status: 500 }
        );
      }
      if (
        targetRoleRow?.role === "CUSTOMER" ||
        targetRoleRow?.role === "WORKER"
      ) {
        return NextResponse.json(
          { error: "Customer and Worker accounts cannot be suspended." },
          { status: 403 }
        );
      }

      await adminClient
        .from("profiles")
        .update({ account_status: "SUSPENDED" })
        .eq("id", payload.targetUserId);

      await revokeAllUserSessions(adminClient, {
        userId: payload.targetUserId,
        actorId: context.userId,
        reason: `ACCOUNT_SUSPENDED: ${payload.reason}`,
      });

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "ACCOUNT_SUSPENDED",
        targetAccountId: payload.targetUserId,
        targetResource: "profiles.account_status",
        previousValue: { account_status: "ACTIVE" },
        newValue: { account_status: "SUSPENDED", reason: payload.reason },
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }

    case "activate_account": {
      await adminClient
        .from("profiles")
        .update({
          account_status: "ACTIVE",
          require_account_recovery: false,
        })
        .eq("id", payload.targetUserId);

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "ACCOUNT_REACTIVATED",
        targetAccountId: payload.targetUserId,
        targetResource: "profiles.account_status",
        newValue: { account_status: "ACTIVE" },
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }

    case "revoke_session": {
      await revokeSingleSession(adminClient, {
        sessionId: payload.sessionId,
        actorId: context.userId,
        reason: "SUPER_ADMIN_REVOKED",
      });

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "SESSION_REVOKED",
        targetResource: `active_sessions:${payload.sessionId}`,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }

    case "revoke_all_sessions": {
      await revokeAllUserSessions(adminClient, {
        userId: payload.targetUserId,
        actorId: context.userId,
        reason: "SUPER_ADMIN_GLOBAL_REVOKE",
      });

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "ALL_USER_SESSIONS_REVOKED",
        targetAccountId: payload.targetUserId,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }

    case "reset_employee_mfa": {
      const { data: targetRole, error: targetRoleError } = await adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", payload.targetUserId)
        .maybeSingle();

      if (targetRoleError) {
        return NextResponse.json(
          { error: "Unable to verify the target employee role." },
          { status: 500 }
        );
      }
      if (
        !targetRole ||
        !["FINANCE", "WORKER"].includes(targetRole.role)
      ) {
        return NextResponse.json(
          { error: "MFA or passkeys can only be reset for staff accounts." },
          { status: 400 }
        );
      }

      const res = await initiateAdminMfaReset(adminClient, {
        actorId: context.userId,
        targetUserId: payload.targetUserId,
        reason: payload.reason,
        ipAddress,
        userAgent,
      });

      if (!res.ok) {
        return NextResponse.json({ error: res.error }, { status: 500 });
      }
      return NextResponse.json(res);
    }

    case "require_account_recovery": {
      await adminClient
        .from("profiles")
        .update({
          account_status: "PENDING_RECOVERY",
          require_account_recovery: true,
        })
        .eq("id", payload.targetUserId);

      await revokeAllUserSessions(adminClient, {
        userId: payload.targetUserId,
        actorId: context.userId,
        reason: "ACCOUNT_RECOVERY_REQUIRED",
      });

      await adminClient.from("account_recovery_requests").insert({
        user_id: payload.targetUserId,
        recovery_type: "IDENTITY_VERIFICATION",
        status: "PENDING",
        approved_by: context.userId,
        notes: payload.reason,
      });

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "ACCOUNT_RECOVERY_REQUIRED",
        targetAccountId: payload.targetUserId,
        newValue: { reason: payload.reason },
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }

    case "resolve_alert": {
      await adminClient
        .from("security_alerts")
        .update({
          resolved_at: new Date().toISOString(),
          resolved_by: context.userId,
        })
        .eq("id", payload.alertId);

      await recordAuditLog(adminClient, {
        actorId: context.userId,
        action: "SECURITY_ALERT_RESOLVED",
        targetResource: `security_alerts:${payload.alertId}`,
        ipAddress,
        userAgent,
      });

      return NextResponse.json({ ok: true });
    }
  }
}
