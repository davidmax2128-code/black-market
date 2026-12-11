import { redirect } from "next/navigation";
import {
  PORTAL_CONFIG,
  ROLE_PERMISSIONS_MATRIX,
  isAuthorizedSuperAdminEmail,
} from "@/lib/auth/constants";
import { getAuthContext, isRecentMfaVerified } from "@/lib/auth/session";
import type { AuthContext, Permission, PortalType } from "@/lib/types/auth";

export interface AuthorizationCheckOptions {
  portal?: PortalType;
  requiredPermission?: Permission;
  requireRecentMfa?: boolean;
}

export type AuthorizationDecision =
  | { allowed: true; context: AuthContext }
  | {
      allowed: false;
      status: 401 | 403;
      code:
        | "UNAUTHENTICATED"
        | "ACCOUNT_SUSPENDED"
        | "SESSION_REVOKED"
        | "SESSION_EXPIRED"
        | "MFA_ENROLLMENT_REQUIRED"
        | "MFA_VERIFICATION_REQUIRED"
        | "MFA_STEPUP_REQUIRED"
        | "FORBIDDEN_PORTAL"
        | "FORBIDDEN_PERMISSION";
      message: string;
    };

/**
 * Pure server-side authorization evaluator (used by API routes, Server Actions, and security tests).
 * Enforces: active status -> portal role -> mandatory staff AAL2 -> permission -> recent step-up MFA.
 */
export function evaluateAuthorization(
  context: AuthContext | null,
  options: AuthorizationCheckOptions = {},
  invalidReason?:
    | "UNAUTHENTICATED"
    | "ACCOUNT_SUSPENDED"
    | "SESSION_REVOKED"
    | "SESSION_EXPIRED"
): AuthorizationDecision {
  if (!context) {
    if (invalidReason === "ACCOUNT_SUSPENDED") {
      return {
        allowed: false,
        status: 403,
        code: "ACCOUNT_SUSPENDED",
        message: "Account is suspended or deactivated. Contact Security Administration.",
      };
    }
    if (invalidReason === "SESSION_REVOKED" || invalidReason === "SESSION_EXPIRED") {
      return {
        allowed: false,
        status: 401,
        code: invalidReason,
        message: "Your session has expired or was revoked. Please sign in again.",
      };
    }
    return {
      allowed: false,
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    };
  }

  if (
    context.profile.account_status === "SUSPENDED" ||
    context.profile.account_status === "DEACTIVATED"
  ) {
    return {
      allowed: false,
      status: 403,
      code: "ACCOUNT_SUSPENDED",
      message: "Account is suspended. Access denied.",
    };
  }

  if (
    context.role === "SUPER_ADMIN" &&
    !isAuthorizedSuperAdminEmail(context.email)
  ) {
    return {
      allowed: false,
      status: 403,
      code: "FORBIDDEN_PORTAL",
      message: "Super Admin access is restricted to its authorized Gmail account.",
    };
  }

  // Mandatory AAL2 MFA enforcement for ALL staff roles
  if (context.isStaff) {
    if (context.profile.require_mfa_reset || !context.hasVerifiedTotpFactor) {
      return {
        allowed: false,
        status: 403,
        code: "MFA_ENROLLMENT_REQUIRED",
        message: "Mandatory two-step verification enrollment is required for staff access.",
      };
    }

    if (context.aal !== "aal2") {
      return {
        allowed: false,
        status: 403,
        code: "MFA_VERIFICATION_REQUIRED",
        message: "AAL2 multi-factor verification is required for staff operations.",
      };
    }
  }

  if (options.portal) {
    const allowedRoles = PORTAL_CONFIG[options.portal].allowedRoles;
    if (!allowedRoles.includes(context.role)) {
      return {
        allowed: false,
        status: 403,
        code: "FORBIDDEN_PORTAL",
        message: `Role ${context.role} is not authorized to access the ${options.portal} portal.`,
      };
    }
  }

  if (options.requiredPermission) {
    const rolePermissions = ROLE_PERMISSIONS_MATRIX[context.role];
    if (!rolePermissions.includes(options.requiredPermission)) {
      return {
        allowed: false,
        status: 403,
        code: "FORBIDDEN_PERMISSION",
        message: `Missing required permission: ${options.requiredPermission}.`,
      };
    }
  }

  if (options.requireRecentMfa) {
    if (context.aal !== "aal2" || !isRecentMfaVerified(context.mfaVerifiedAt)) {
      return {
        allowed: false,
        status: 403,
        code: "MFA_STEPUP_REQUIRED",
        message: "Recent TOTP MFA verification is required for this sensitive action.",
      };
    }
  }

  return { allowed: true, context };
}

/**
 * Server Component portal guard: redirects cleanly if unauthenticated, AAL1 staff, or wrong portal.
 */
export async function requirePortalPageAccess(
  portal: PortalType,
  requiredPermission?: Permission
): Promise<AuthContext> {
  const { context, invalidReason } = await getAuthContext();
  const decision = evaluateAuthorization(
    context,
    { portal, requiredPermission },
    invalidReason
  );

  if (!decision.allowed) {
    const loginPath = PORTAL_CONFIG[portal].loginPath;
    switch (decision.code) {
      case "UNAUTHENTICATED":
        redirect(`${loginPath}?reason=auth_required`);
      case "SESSION_REVOKED":
        redirect(`${loginPath}?reason=session_revoked`);
      case "SESSION_EXPIRED":
        redirect(`${loginPath}?reason=session_expired`);
      case "ACCOUNT_SUSPENDED":
        redirect(`${loginPath}?reason=account_suspended`);
      case "MFA_ENROLLMENT_REQUIRED":
        redirect(`/auth/mfa/enroll?portal=${portal}`);
      case "MFA_VERIFICATION_REQUIRED":
        redirect(`/auth/mfa/verify?next=${encodeURIComponent(PORTAL_CONFIG[portal].dashboardPath)}`);
      case "FORBIDDEN_PORTAL":
      case "FORBIDDEN_PERMISSION":
        redirect(`${loginPath}?reason=forbidden_portal`);
      default:
        redirect(loginPath);
    }
  }

  return decision.context;
}

/**
 * API route guard returning HTTP 401/403 JSON decisions without trusting frontend claims.
 */
export async function requireApiAuth(
  options: AuthorizationCheckOptions = {}
): Promise<AuthorizationDecision> {
  const { context, invalidReason } = await getAuthContext();
  return evaluateAuthorization(context, options, invalidReason);
}
