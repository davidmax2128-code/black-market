import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PortalType } from "@/lib/types/auth";

const REDACTED_KEYS = new Set([
  "password",
  "pass",
  "secret",
  "token",
  "access_token",
  "refresh_token",
  "oauth_secret",
  "client_secret",
  "totp_secret",
  "mfa_secret",
  "recovery_code",
  "recovery_codes",
  "service_role_key",
]);

/**
 * Recursively strips sensitive credential fields before writing any audit or security event.
 */
export function sanitizeLogPayload(
  input: Record<string, unknown> | null | undefined
): Record<string, unknown> | null {
  if (!input) return null;
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    const lower = key.toLowerCase();
    if (
      REDACTED_KEYS.has(lower) ||
      lower.includes("password") ||
      lower.includes("secret") ||
      lower.includes("recovery_code")
    ) {
      output[key] = "[REDACTED]";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      output[key] = sanitizeLogPayload(value as Record<string, unknown>);
    } else {
      output[key] = value;
    }
  }
  return output;
}

export interface AuditLogInput {
  actorId: string | null;
  action: string;
  targetAccountId?: string | null;
  targetResource?: string | null;
  previousValue?: Record<string, unknown> | null;
  newValue?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

export async function recordAuditLog(
  adminClient: SupabaseClient,
  input: AuditLogInput
): Promise<void> {
  await adminClient.from("audit_logs").insert({
    actor_id: input.actorId,
    action: input.action,
    target_account_id: input.targetAccountId ?? null,
    target_resource: input.targetResource ?? null,
    previous_value: sanitizeLogPayload(input.previousValue),
    new_value: sanitizeLogPayload(input.newValue),
    ip_address: input.ipAddress ?? null,
    user_agent: input.userAgent ?? null,
    request_id: input.requestId ?? null,
  });
}

export interface LoginEventInput {
  userId?: string | null;
  email: string;
  portal: PortalType | "SUPER_ADMIN";
  authMethod:
    | "PASSWORD"
    | "GOOGLE_OAUTH"
    | "TOTP_MFA"
    | "RECOVERY_CODE"
    | "INVITE_REDEEM";
  success: boolean;
  failureReason?: string | null;
  aalLevel?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export async function recordLoginEvent(
  adminClient: SupabaseClient,
  input: LoginEventInput
): Promise<void> {
  await adminClient.from("login_events").insert({
    user_id: input.userId ?? null,
    email: input.email.toLowerCase(),
    portal: input.portal,
    auth_method: input.authMethod,
    success: input.success,
    failure_reason: input.failureReason ?? null,
    aal_level: input.aalLevel ?? null,
    ip_address: input.ipAddress ?? null,
    user_agent: input.userAgent ?? null,
  });
}

export interface MfaSecurityEventInput {
  userId: string;
  eventType:
    | "ENROLLMENT_STARTED"
    | "ENROLLMENT_COMPLETED"
    | "CHALLENGE_CREATED"
    | "VERIFICATION_SUCCEEDED"
    | "VERIFICATION_FAILED"
    | "RECOVERY_CODE_GENERATED"
    | "RECOVERY_CODE_USED"
    | "FACTOR_REMOVED"
    | "ADMIN_MFA_RESET_INITIATED"
    | "ADMIN_MFA_RESET_COMPLETED";
  factorId?: string | null;
  aalLevel?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordMfaEvent(
  adminClient: SupabaseClient,
  input: MfaSecurityEventInput
): Promise<void> {
  await adminClient.from("mfa_security_events").insert({
    user_id: input.userId,
    event_type: input.eventType,
    factor_id: input.factorId ?? null,
    aal_level: input.aalLevel ?? null,
    ip_address: input.ipAddress ?? null,
    user_agent: input.userAgent ?? null,
    metadata: sanitizeLogPayload(input.metadata) ?? {},
  });
}

export async function createSecurityAlert(
  adminClient: SupabaseClient,
  params: {
    severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    category: string;
    message: string;
    targetUserId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await adminClient.from("security_alerts").insert({
    severity: params.severity,
    category: params.category,
    message: params.message,
    target_user_id: params.targetUserId ?? null,
    metadata: sanitizeLogPayload(params.metadata) ?? {},
  });
}
