import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  PORTAL_CONFIG,
  ROLE_TO_DEFAULT_PORTAL,
  isAuthorizedSuperAdminEmail,
  isStaffRole,
} from "@/lib/auth/constants";
import {
  createSecurityAlert,
  recordAuditLog,
  recordLoginEvent,
} from "@/lib/auth/audit";
import { redeemStaffInvitation } from "@/lib/auth/invitations";
import { normalizeEmail, sanitizeRedirectPath } from "@/lib/auth/security-utils";
import { registerActiveSession } from "@/lib/auth/session";
import type { AalLevel, AppRole, PortalType } from "@/lib/types/auth";

export interface ResolvePostAuthParams {
  user: User;
  portal: PortalType;
  authMethod: "GOOGLE_OAUTH" | "PASSWORD";
  aal: AalLevel;
  hasVerifiedTotpFactor: boolean;
  inviteToken?: string | null;
  requestedNext?: string | null;
  ipAddress: string;
  userAgent: string;
}

export type PostAuthOutcome =
  | {
      allowed: true;
      redirectTo: string;
      role: AppRole;
    }
  | {
      allowed: false;
      redirectTo: string;
      code: string;
      error: string;
    };

/**
 * Authoritative post-authentication identity, role, invitation, and MFA router.
 * Enforces:
 * - No automatic staff account creation from Google OAuth or domain email.
 * - Safe customer account creation/linking on Customer portal only.
 * - Strict portal role check.
 * - Mandatory AAL2 MFA enrollment/verification for all staff roles.
 */
export async function resolvePostAuthFlow(
  adminClient: SupabaseClient,
  params: ResolvePostAuthParams
): Promise<PostAuthOutcome> {
  const email = normalizeEmail(params.user.email ?? "");
  if (!email) {
    return {
      allowed: false,
      redirectTo: `${PORTAL_CONFIG[params.portal].loginPath}?reason=missing_email`,
      code: "MISSING_EMAIL",
      error: "Verified email address is required.",
    };
  }

  if (
    params.portal === "SUPER_ADMIN" &&
    !isAuthorizedSuperAdminEmail(email)
  ) {
    await Promise.all([
      recordLoginEvent(adminClient, {
        userId: params.user.id,
        email,
        portal: params.portal,
        authMethod: params.authMethod,
        success: false,
        failureReason: "SUPER_ADMIN_EMAIL_NOT_ALLOWLISTED",
        aalLevel: params.aal,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      }),
      createSecurityAlert(adminClient, {
        severity: "CRITICAL",
        category: "UNAUTHORIZED_SUPER_ADMIN_LOGIN",
        message: `User ${email} attempted to authenticate into the Super Admin portal.`,
        targetUserId: params.user.id,
      }),
    ]);

    return {
      allowed: false,
      redirectTo: `${PORTAL_CONFIG.SUPER_ADMIN.loginPath}?reason=super_admin_email_not_allowed`,
      code: "SUPER_ADMIN_EMAIL_NOT_ALLOWED",
      error: "This Super Admin login is restricted to its authorized Gmail account.",
    };
  }

  const emailConfirmed = Boolean(
    params.user.email_confirmed_at ||
      params.user.app_metadata?.provider === "google"
  );

  // Check if profile exists and check suspension
  const [{ data: existingProfile }, { data: existingRoleRow }] =
    await Promise.all([
      adminClient
        .from("profiles")
        .select("*")
        .eq("id", params.user.id)
        .maybeSingle(),
      adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", params.user.id)
        .maybeSingle(),
    ]);

  if (
    existingProfile &&
    (existingProfile.account_status === "SUSPENDED" ||
      existingProfile.account_status === "DEACTIVATED")
  ) {
    await Promise.all([
      recordLoginEvent(adminClient, {
        userId: params.user.id,
        email,
        portal: params.portal,
        authMethod: params.authMethod,
        success: false,
        failureReason: "ACCOUNT_SUSPENDED",
        aalLevel: params.aal,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      }),
      createSecurityAlert(adminClient, {
        severity: "MEDIUM",
        category: "SUSPENDED_LOGIN_ATTEMPT",
        message: `Suspended account ${email} attempted login on ${params.portal} portal.`,
        targetUserId: params.user.id,
      }),
    ]);

    return {
      allowed: false,
      redirectTo: `${PORTAL_CONFIG[params.portal].loginPath}?reason=account_suspended`,
      code: "ACCOUNT_SUSPENDED",
      error: "This account has been suspended by Security Administration.",
    };
  }

  // Handle explicit invitation token redemption
  if (params.inviteToken) {
    const redemption = await redeemStaffInvitation(adminClient, {
      rawToken: params.inviteToken,
      userId: params.user.id,
      authenticatedEmail: email,
      emailVerified: emailConfirmed,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    if (!redemption.ok) {
      return {
        allowed: false,
        redirectTo: `/auth/invite?token=${encodeURIComponent(params.inviteToken)}&error=${encodeURIComponent(redemption.code)}`,
        code: redemption.code,
        error: redemption.error,
      };
    }

    await registerActiveSession(adminClient, {
      userId: params.user.id,
      portal: redemption.portal,
      aalLevel: params.aal,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return {
      allowed: true,
      redirectTo: `/auth/mfa/enroll?portal=${redemption.portal}`,
      role: redemption.assignedRole,
    };
  }

  let role = existingRoleRow?.role as AppRole | undefined;

  // No role yet -> either Customer self-registration OR authorized pending staff invitation
  if (!role) {
    if (params.portal === "CUSTOMER") {
      const nowIso = new Date().toISOString();
      const fullName =
        (params.user.user_metadata?.full_name as string | undefined) ??
        (params.user.user_metadata?.name as string | undefined) ??
        email.split("@")[0];
      const avatarUrl =
        (params.user.user_metadata?.avatar_url as string | undefined) ?? null;

      await adminClient.from("profiles").upsert(
        {
          id: params.user.id,
          email,
          full_name: fullName,
          avatar_url: avatarUrl,
          account_status: "ACTIVE",
          last_login_at: nowIso,
          last_login_portal: "CUSTOMER",
          last_login_ip: params.ipAddress,
          last_login_user_agent: params.userAgent,
        },
        { onConflict: "id" }
      );

      await adminClient.from("user_roles").upsert(
        {
          user_id: params.user.id,
          role: "CUSTOMER",
          assigned_at: nowIso,
        },
        { onConflict: "user_id" }
      );

      await adminClient.from("customer_profiles").upsert(
        { user_id: params.user.id },
        { onConflict: "user_id" }
      );

      role = "CUSTOMER";

      await recordAuditLog(adminClient, {
        actorId: params.user.id,
        action: "CUSTOMER_SELF_REGISTERED",
        targetAccountId: params.user.id,
        targetResource: "customer_profiles",
        newValue: { email, auth_method: params.authMethod },
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      });
    } else {
      // Staff portal: check ONLY for a valid, pending, unexpired invitation for this exact verified email
      const { data: pendingInvite } = await adminClient
        .from("staff_invitations")
        .select("id")
        .eq("email", email)
        .eq("status", "PENDING")
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();

      if (pendingInvite && emailConfirmed) {
        const redemption = await redeemStaffInvitation(adminClient, {
          invitationId: pendingInvite.id,
          userId: params.user.id,
          authenticatedEmail: email,
          emailVerified: true,
          ipAddress: params.ipAddress,
          userAgent: params.userAgent,
        });

        if (redemption.ok) {
          role = redemption.assignedRole;
        }
      }

      if (!role) {
        // CRITICAL SECURITY RULE: Never auto-create staff accounts via Google OAuth or domain match!
        await Promise.all([
          recordLoginEvent(adminClient, {
            userId: params.user.id,
            email,
            portal: params.portal,
            authMethod: params.authMethod,
            success: false,
            failureReason: "UNINVITED_STAFF_ACCESS_DENIED",
            aalLevel: params.aal,
            ipAddress: params.ipAddress,
            userAgent: params.userAgent,
          }),
          createSecurityAlert(adminClient, {
            severity: "HIGH",
            category: "UNAUTHORIZED_STAFF_PORTAL_ATTEMPT",
            message: `Uninvited user ${email} attempted to authenticate into ${params.portal} staff portal.`,
            targetUserId: params.user.id,
          }),
        ]);

        return {
          allowed: false,
          redirectTo: `${PORTAL_CONFIG[params.portal].loginPath}?reason=staff_invite_required`,
          code: "STAFF_INVITE_REQUIRED",
          error:
            "Access denied. Staff portals require an authorized employee invitation and pre-assigned role.",
        };
      }
    }
  }

  // Enforce portal authorization against existing authoritative role
  if (params.portal === "ADMIN" && role === "SUPER_ADMIN") {
    await Promise.all([
      recordLoginEvent(adminClient, {
        userId: params.user.id,
        email,
        portal: params.portal,
        authMethod: params.authMethod,
        success: false,
        failureReason: "SUPER_ADMIN_MUST_USE_DEDICATED_LOGIN",
        aalLevel: params.aal,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      }),
      createSecurityAlert(adminClient, {
        severity: "HIGH",
        category: "SUPER_ADMIN_ADMIN_LOGIN_ATTEMPT",
        message: `Super Admin ${email} attempted to authenticate through the Admin login.`,
        targetUserId: params.user.id,
      }),
    ]);

    return {
      allowed: false,
      redirectTo: `${PORTAL_CONFIG.SUPER_ADMIN.loginPath}?reason=super_admin_login_required`,
      code: "SUPER_ADMIN_LOGIN_REQUIRED",
      error: "Super Admin accounts must use the dedicated Super Admin login.",
    };
  }

  const allowedRoles = PORTAL_CONFIG[params.portal].allowedRoles;
  if (!allowedRoles.includes(role)) {
    await Promise.all([
      recordLoginEvent(adminClient, {
        userId: params.user.id,
        email,
        portal: params.portal,
        authMethod: params.authMethod,
        success: false,
        failureReason: `ROLE_${role}_FORBIDDEN_ON_${params.portal}`,
        aalLevel: params.aal,
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
      }),
      createSecurityAlert(adminClient, {
        severity: "MEDIUM",
        category: "PORTAL_CROSS_ACCESS_ATTEMPT",
        message: `User ${email} (${role}) attempted login on ${params.portal} portal.`,
        targetUserId: params.user.id,
      }),
    ]);

    return {
      allowed: false,
      redirectTo: `${PORTAL_CONFIG[params.portal].loginPath}?reason=forbidden_portal`,
      code: "FORBIDDEN_PORTAL",
      error: `Your account (${role}) is not authorized for the ${params.portal} portal.`,
    };
  }

  const nowIso = new Date().toISOString();
  await adminClient
    .from("profiles")
    .update({
      last_login_at: nowIso,
      last_login_portal: params.portal,
      last_login_ip: params.ipAddress,
      last_login_user_agent: params.userAgent,
    })
    .eq("id", params.user.id);

  await Promise.all([
    registerActiveSession(adminClient, {
      userId: params.user.id,
      portal: params.portal,
      aalLevel: params.aal,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    }),
    recordLoginEvent(adminClient, {
      userId: params.user.id,
      email,
      portal: params.portal,
      authMethod: params.authMethod,
      success: true,
      aalLevel: params.aal,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    }),
  ]);

  const defaultDashboard = PORTAL_CONFIG[ROLE_TO_DEFAULT_PORTAL[role]].dashboardPath;
  const safeNext = sanitizeRedirectPath(params.requestedNext, defaultDashboard);

  // Mandatory MFA gate for ALL staff roles
  if (isStaffRole(role)) {
    if (existingProfile?.require_mfa_reset || !params.hasVerifiedTotpFactor) {
      return {
        allowed: true,
        redirectTo: `/auth/mfa/enroll?portal=${params.portal}`,
        role,
      };
    }

    if (params.aal !== "aal2") {
      return {
        allowed: true,
        redirectTo: `/auth/mfa/verify?next=${encodeURIComponent(safeNext)}`,
        role,
      };
    }
  }

  return {
    allowed: true,
    redirectTo: safeNext,
    role,
  };
}
