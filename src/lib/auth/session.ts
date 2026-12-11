import "server-only";
import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ROLE_PERMISSIONS_MATRIX,
  SESSION_POLICY,
  isStaffRole,
} from "@/lib/auth/constants";
import { generateSecureToken, sha256Hex } from "@/lib/auth/security-utils";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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
  }
): Promise<{ sessionId: string | null; rawSessionToken: string }> {
  const rawSessionToken = generateSecureToken(32);
  const tokenHash = sha256Hex(rawSessionToken);
  const now = Date.now();
  const idleTimeoutAt = new Date(
    now + SESSION_POLICY.IDLE_TIMEOUT_SECONDS * 1000
  ).toISOString();
  const expiresAt = new Date(
    now + SESSION_POLICY.ABSOLUTE_LIFETIME_SECONDS * 1000
  ).toISOString();

  const { data } = await adminClient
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

  if (params.setCookie !== false) {
    try {
      const cookieStore = await cookies();
      cookieStore.set(NEXORA_SESSION_COOKIE, rawSessionToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_POLICY.ABSOLUTE_LIFETIME_SECONDS,
      });
    } catch {
      // Ignore if called where cookies cannot be mutated
    }
  }

  return { sessionId: data?.id ?? null, rawSessionToken };
}

export async function upgradeActiveSessionToAal2(
  adminClient: SupabaseClient,
  userId: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(NEXORA_SESSION_COOKIE)?.value;
    if (rawToken) {
      await adminClient
        .from("active_sessions")
        .update({
          aal_level: "aal2",
          mfa_verified_at: nowIso,
          last_active_at: nowIso,
        })
        .eq("session_token_hash", sha256Hex(rawToken))
        .eq("user_id", userId)
        .is("revoked_at", null);
    }
  } catch {
    // Ignore cookie read issues in non-request contexts
  }

  await adminClient
    .from("profiles")
    .update({ mfa_verified_at: nowIso })
    .eq("id", userId);
}

export async function validateAndTouchSession(
  adminClient: SupabaseClient,
  userId: string
): Promise<{
  valid: boolean;
  reason?: "REVOKED" | "IDLE_TIMEOUT" | "ABSOLUTE_EXPIRED";
  sessionId: string | null;
  mfaVerifiedAt: string | null;
}> {
  let rawToken: string | undefined;
  try {
    const cookieStore = await cookies();
    rawToken = cookieStore.get(NEXORA_SESSION_COOKIE)?.value;
  } catch {
    return { valid: true, sessionId: null, mfaVerifiedAt: null };
  }

  if (!rawToken) {
    return { valid: true, sessionId: null, mfaVerifiedAt: null };
  }

  const tokenHash = sha256Hex(rawToken);
  const { data: sessionRow } = await adminClient
    .from("active_sessions")
    .select(
      "id, revoked_at, idle_timeout_at, expires_at, mfa_verified_at"
    )
    .eq("session_token_hash", tokenHash)
    .eq("user_id", userId)
    .maybeSingle();

  if (!sessionRow) {
    return { valid: true, sessionId: null, mfaVerifiedAt: null };
  }

  if (sessionRow.revoked_at) {
    return {
      valid: false,
      reason: "REVOKED",
      sessionId: sessionRow.id,
      mfaVerifiedAt: null,
    };
  }

  const now = Date.now();
  if (new Date(sessionRow.expires_at).getTime() < now) {
    return {
      valid: false,
      reason: "ABSOLUTE_EXPIRED",
      sessionId: sessionRow.id,
      mfaVerifiedAt: null,
    };
  }

  if (new Date(sessionRow.idle_timeout_at).getTime() < now) {
    return {
      valid: false,
      reason: "IDLE_TIMEOUT",
      sessionId: sessionRow.id,
      mfaVerifiedAt: null,
    };
  }

  // Slide idle timeout window forward
  await adminClient
    .from("active_sessions")
    .update({
      last_active_at: new Date(now).toISOString(),
      idle_timeout_at: new Date(
        now + SESSION_POLICY.IDLE_TIMEOUT_SECONDS * 1000
      ).toISOString(),
    })
    .eq("id", sessionRow.id);

  return {
    valid: true,
    sessionId: sessionRow.id,
    mfaVerifiedAt: sessionRow.mfa_verified_at,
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
    { data: profile },
    { data: roleRow },
    { data: aalData },
    { data: factorsData },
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

  if (!sessionCheck.valid) {
    return {
      context: null,
      invalidReason:
        sessionCheck.reason === "REVOKED"
          ? "SESSION_REVOKED"
          : "SESSION_EXPIRED",
    };
  }

  const typedProfile: UserProfile = profile ?? {
    id: user.id,
    email: (user.email ?? "").toLowerCase(),
    full_name:
      (user.user_metadata?.full_name as string | undefined) ??
      (user.user_metadata?.name as string | undefined) ??
      "",
    avatar_url: (user.user_metadata?.avatar_url as string | undefined) ?? null,
    account_status: "ACTIVE",
    mfa_enabled: false,
    mfa_enrolled_at: null,
    mfa_verified_at: null,
    require_mfa_reset: false,
    require_account_recovery: false,
    last_login_at: null,
    last_login_portal: null,
    created_at: user.created_at,
  };

  if (
    typedProfile.account_status === "SUSPENDED" ||
    typedProfile.account_status === "DEACTIVATED"
  ) {
    return { context: null, invalidReason: "ACCOUNT_SUSPENDED" };
  }

  const role = (roleRow?.role as AppRole | undefined) ?? "CUSTOMER";
  const aal: AalLevel =
    aalData?.currentLevel === "aal2" ? "aal2" : "aal1";
  const verifiedTotpFactors = (factorsData?.totp ?? []).filter(
    (f) => f.status === "verified"
  );

  return {
    context: {
      userId: user.id,
      email: typedProfile.email,
      profile: typedProfile,
      role,
      permissions: [...ROLE_PERMISSIONS_MATRIX[role]],
      aal,
      hasVerifiedTotpFactor: verifiedTotpFactors.length > 0,
      isStaff: isStaffRole(role),
      mfaVerifiedAt: sessionCheck.mfaVerifiedAt ?? typedProfile.mfa_verified_at,
      sessionId: sessionCheck.sessionId,
    },
  };
}
