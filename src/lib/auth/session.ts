import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  CUSTOMER_REMEMBER_COOKIE,
  CUSTOMER_REMEMBER_MAX_AGE_SECONDS,
  ROLE_PERMISSIONS_MATRIX,
  isStaffRole,
} from "@/lib/auth/constants";
import { SESSION_POLICY } from "@/lib/auth/session-policy";
import { generateSecureToken, sha256Hex } from "@/lib/auth/security-utils";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getOptionalEnv } from "@/lib/env";
import type {
  AalLevel,
  AppRole,
  AuthContext,
  PortalType,
  UserProfile,
} from "@/lib/types/auth";

export const NEXORA_SESSION_COOKIE = "nexora_sid";

export async function registerActiveSession(
  adminClient: SupabaseClient,
  params: {
    userId: string;
    portal: PortalType;
    aalLevel: AalLevel;
    ipAddress: string;
    userAgent: string;
    setCookie?: boolean;
    rememberCustomerSession?: boolean;
  }
): Promise<{ sessionId: string; rawSessionToken: string }> {
  const rawSessionToken = generateSecureToken(32);
  const tokenHash = sha256Hex(rawSessionToken);
  const now = Date.now();
  const sessionLifetimeSeconds =
    params.portal === "CUSTOMER" && params.rememberCustomerSession
      ? CUSTOMER_REMEMBER_MAX_AGE_SECONDS
      : SESSION_POLICY.ABSOLUTE_LIFETIME_SECONDS;
  const idleTimeoutSeconds =
    params.portal === "CUSTOMER" && params.rememberCustomerSession
      ? CUSTOMER_REMEMBER_MAX_AGE_SECONDS
      : SESSION_POLICY.IDLE_TIMEOUT_SECONDS;
  const idleTimeoutAt = new Date(
    now + idleTimeoutSeconds * 1000
  ).toISOString();
  const expiresAt = new Date(
    now + sessionLifetimeSeconds * 1000
  ).toISOString();

  const { data, error } = await adminClient
    .from("active_sessions")
    .insert({
      user_id: params.userId,
      session_token_hash: tokenHash,
      portal: params.portal,
      device_info: params.userAgent.slice(0, 120),
      ip_address: params.ipAddress,
      user_agent: params.userAgent,
      aal_level: params.aalLevel,
      mfa_verified_at:
        params.aalLevel === "aal2" ? new Date().toISOString() : null,
      idle_timeout_at: idleTimeoutAt,
      expires_at: expiresAt,
    })
    .select("id")
    .maybeSingle();

  if (error || !data?.id) {
    throw new Error(
      `Could not register active session: ${error?.message ?? "database returned no session ID."}`
    );
  }

  if (params.setCookie !== false) {
    const cookieStore = await cookies();
    cookieStore.set(NEXORA_SESSION_COOKIE, rawSessionToken, {
      httpOnly: true,
      secure: getOptionalEnv().NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: sessionLifetimeSeconds,
    });
  }

  return { sessionId: data.id, rawSessionToken };
}

export async function upgradeActiveSessionToAal2(
  adminClient: SupabaseClient,
  userId: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(NEXORA_SESSION_COOKIE)?.value;
  if (!rawToken) {
    throw new Error("TOTP verification requires an active session.");
  }

  const { data: session, error: sessionError } = await adminClient
    .from("active_sessions")
    .update({
      aal_level: "aal2",
      mfa_verified_at: nowIso,
      last_active_at: nowIso,
    })
    .eq("session_token_hash", sha256Hex(rawToken))
    .eq("user_id", userId)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .gt("idle_timeout_at", nowIso)
    .select("id")
    .maybeSingle();

  if (sessionError || !session) {
    throw new Error(
      `Could not upgrade the active session to AAL2: ${sessionError?.message ?? "active session was not found or has expired."}`
    );
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .update({ mfa_verified_at: nowIso })
    .eq("id", userId);

  if (profileError) {
    throw new Error(`Could not update MFA verification time: ${profileError.message}`);
  }
}

export async function upgradeActiveSessionWithPasskey(
  adminClient: SupabaseClient,
  userId: string
): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(NEXORA_SESSION_COOKIE)?.value;
  if (!rawToken) {
    throw new Error("Finance passkey verification requires an active session.");
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await adminClient
    .from("active_sessions")
    .update({
      aal_level: "aal2",
      mfa_verified_at: nowIso,
      passkey_verified_at: nowIso,
      last_active_at: nowIso,
    })
    .eq("session_token_hash", sha256Hex(rawToken))
    .eq("user_id", userId)
    .eq("portal", "FINANCE")
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .gt("idle_timeout_at", nowIso)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    throw new Error(
      error?.message ?? "The active Finance session could not be verified."
    );
  }
}

export async function validateAndTouchSession(
  adminClient: SupabaseClient,
  userId: string
): Promise<{
  valid: boolean;
  reason?: "REVOKED" | "IDLE_TIMEOUT" | "ABSOLUTE_EXPIRED" | "NOT_FOUND";
  sessionId: string | null;
  mfaVerifiedAt: string | null;
  aalLevel: AalLevel | null;
  passkeyVerifiedAt: string | null;
}> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(NEXORA_SESSION_COOKIE)?.value;

  if (!rawToken) {
    return {
      valid: false,
      reason: "NOT_FOUND",
      sessionId: null,
      mfaVerifiedAt: null,
      aalLevel: null,
      passkeyVerifiedAt: null,
    };
  }

  const tokenHash = sha256Hex(rawToken);
  const { data: sessionRow, error: sessionError } = await adminClient
    .from("active_sessions")
    .select(
      "id, portal, revoked_at, idle_timeout_at, expires_at, mfa_verified_at, aal_level, passkey_verified_at"
    )
    .eq("session_token_hash", tokenHash)
    .eq("user_id", userId)
    .maybeSingle();

  if (sessionError) {
    throw new Error(`Could not verify active session: ${sessionError.message}`);
  }

  if (!sessionRow) {
    return {
      valid: false,
      reason: "NOT_FOUND",
      sessionId: null,
      mfaVerifiedAt: null,
      aalLevel: null,
      passkeyVerifiedAt: null,
    };
  }

  if (sessionRow.revoked_at) {
    return {
      valid: false,
      reason: "REVOKED",
      sessionId: sessionRow.id,
      mfaVerifiedAt: null,
      aalLevel: null,
      passkeyVerifiedAt: null,
    };
  }

  const now = Date.now();
  const expiresAt = new Date(sessionRow.expires_at).getTime();
  const idleTimeoutAt = new Date(sessionRow.idle_timeout_at).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= now) {
    return {
      valid: false,
      reason: "ABSOLUTE_EXPIRED",
      sessionId: sessionRow.id,
      mfaVerifiedAt: null,
      aalLevel: null,
      passkeyVerifiedAt: null,
    };
  }

  if (!Number.isFinite(idleTimeoutAt) || idleTimeoutAt <= now) {
    return {
      valid: false,
      reason: "IDLE_TIMEOUT",
      sessionId: sessionRow.id,
      mfaVerifiedAt: null,
      aalLevel: null,
      passkeyVerifiedAt: null,
    };
  }

  let rememberCustomerSession = false;
  try {
    const cookieStore = await cookies();
    rememberCustomerSession =
      sessionRow.portal === "CUSTOMER" &&
      cookieStore.get(CUSTOMER_REMEMBER_COOKIE)?.value === "1";
  } catch {
    rememberCustomerSession = false;
  }
  const idleTimeoutSeconds = rememberCustomerSession
    ? CUSTOMER_REMEMBER_MAX_AGE_SECONDS
    : SESSION_POLICY.IDLE_TIMEOUT_SECONDS;

  const nowIso = new Date(now).toISOString();
  const { data: touchedSession, error: touchError } = await adminClient
    .from("active_sessions")
    .update({
      last_active_at: nowIso,
      idle_timeout_at: new Date(
        now + idleTimeoutSeconds * 1000
      ).toISOString(),
    })
    .eq("id", sessionRow.id)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .gt("idle_timeout_at", nowIso)
    .select("id")
    .maybeSingle();

  if (touchError) {
    throw new Error(`Could not update active session activity: ${touchError.message}`);
  }
  if (!touchedSession) {
    return {
      valid: false,
      reason: "NOT_FOUND",
      sessionId: null,
      mfaVerifiedAt: null,
      aalLevel: null,
      passkeyVerifiedAt: null,
    };
  }

  return {
    valid: true,
    sessionId: sessionRow.id,
    mfaVerifiedAt: sessionRow.mfa_verified_at,
    aalLevel: sessionRow.aal_level === "aal2" ? "aal2" : "aal1",
    passkeyVerifiedAt: sessionRow.passkey_verified_at,
  };
}

export async function revokeSingleSession(
  adminClient: SupabaseClient,
  params: { sessionId: string; actorId: string; reason?: string }
): Promise<void> {
  await adminClient
    .from("active_sessions")
    .update({
      revoked_at: new Date().toISOString(),
      revoked_by: params.actorId,
      revoke_reason: params.reason ?? "ADMINISTRATIVE_REVOCATION",
    })
    .eq("id", params.sessionId)
    .is("revoked_at", null);
}

export async function revokeAllUserSessions(
  adminClient: SupabaseClient,
  params: { userId: string; actorId: string; reason?: string }
): Promise<void> {
  await adminClient
    .from("active_sessions")
    .update({
      revoked_at: new Date().toISOString(),
      revoked_by: params.actorId,
      revoke_reason: params.reason ?? "LOGOUT_ALL_DEVICES",
    })
    .eq("user_id", params.userId)
    .is("revoked_at", null);

  try {
    await adminClient.auth.admin.signOut(params.userId, "global");
  } catch {
    // Supabase signOut global may fail in unit mocks or already signed-out state
  }
}

export function isRecentMfaVerified(
  mfaVerifiedAt: string | null | undefined
): boolean {
  if (!mfaVerifiedAt) return false;
  const elapsedMs = Date.now() - new Date(mfaVerifiedAt).getTime();
  return elapsedMs <= SESSION_POLICY.MFA_STEPUP_WINDOW_SECONDS * 1000;
}

/**
 * Resolves authoritative server-side AuthContext from Supabase Auth + PostgreSQL.
 * Never trusts client-provided roles or claims.
 */
export async function getAuthContext(): Promise<{
  context: AuthContext | null;
  invalidReason?:
    | "UNAUTHENTICATED"
    | "ACCOUNT_SUSPENDED"
    | "SESSION_REVOKED"
    | "SESSION_EXPIRED";
}> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { context: null, invalidReason: "UNAUTHENTICATED" };
  }

  const adminClient = createSupabaseAdminClient();

  const [
    { data: profile, error: profileError },
    { data: roleRow, error: roleError },
    { data: aalData, error: aalError },
    { data: factorsData, error: factorsError },
    sessionCheck,
  ] = await Promise.all([
    adminClient.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
    validateAndTouchSession(adminClient, user.id),
  ]);

  if (profileError) {
    throw new Error(`Could not verify account profile: ${profileError.message}`);
  }
  if (roleError) {
    throw new Error(`Could not verify account role: ${roleError.message}`);
  }
  if (aalError) {
    throw new Error(`Could not verify authentication assurance level: ${aalError.message}`);
  }
  if (factorsError) {
    throw new Error(`Could not verify enrolled MFA factors: ${factorsError.message}`);
  }

  if (!sessionCheck.valid) {
    return {
      context: null,
      invalidReason:
        sessionCheck.reason === "REVOKED"
          ? "SESSION_REVOKED"
          : "SESSION_EXPIRED",
    };
  }

  if (!profile || !roleRow) {
    return { context: null, invalidReason: "UNAUTHENTICATED" };
  }

  if (profile.account_status === "SUSPENDED" || profile.account_status === "DEACTIVATED") {
    return { context: null, invalidReason: "ACCOUNT_SUSPENDED" };
  }

  const roleValue = roleRow.role;
  if (
    typeof roleValue !== "string" ||
    !Object.prototype.hasOwnProperty.call(ROLE_PERMISSIONS_MATRIX, roleValue)
  ) {
    return { context: null, invalidReason: "UNAUTHENTICATED" };
  }
  const role = roleValue as AppRole;
  let hasFinancePasskey = false;
  if (role === "FINANCE") {
    const { data: passkey, error: passkeyError } = await adminClient
      .from("finance_passkeys")
      .select("id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();
    if (passkeyError) {
      throw new Error(`Could not verify Finance passkey enrollment: ${passkeyError.message}`);
    }
    hasFinancePasskey = Boolean(passkey);
  }
  let employeeStatus: "ACTIVE" | "INACTIVE" | null = null;
  if (role === "WORKER") {
    const { data: employee, error: employeeError } = await adminClient
      .from("employee_profiles")
      .select("employment_status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (employeeError) {
      throw new Error(`Could not verify Worker employment status: ${employeeError.message}`);
    }
    employeeStatus =
      employee?.employment_status === "ACTIVE" ? "ACTIVE" : "INACTIVE";
  }
  const aal: AalLevel =
    role === "FINANCE"
      ? sessionCheck.passkeyVerifiedAt && sessionCheck.aalLevel === "aal2"
        ? "aal2"
        : "aal1"
      : aalData?.currentLevel === "aal2"
        ? "aal2"
        : "aal1";
  const verifiedTotpFactors = (factorsData?.totp ?? []).filter(
    (f) => f.status === "verified"
  );

  return {
    context: {
      userId: user.id,
      email: profile.email,
      profile: profile as UserProfile,
      role,
      permissions: [...ROLE_PERMISSIONS_MATRIX[role]],
      aal,
      hasVerifiedTotpFactor: verifiedTotpFactors.length > 0,
      hasFinancePasskey,
      isStaff: isStaffRole(role),
      employeeStatus,
      mfaVerifiedAt:
        role === "FINANCE"
          ? sessionCheck.passkeyVerifiedAt
          : sessionCheck.mfaVerifiedAt ?? profile.mfa_verified_at,
      sessionId: sessionCheck.sessionId,
    },
  };
}
