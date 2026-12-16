import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAuditLog, recordMfaEvent } from "@/lib/auth/audit";
import {
  generateRecoveryCodes,
  normalizeRecoveryCode,
  sha256Hex,
} from "@/lib/auth/security-utils";
import { revokeAllUserSessions } from "@/lib/auth/session";

/**
 * Generates 10 single-use recovery codes, persists ONLY SHA-256 hashes,
 * and returns plaintext codes once for immediate display at setup time.
 */
export async function issueRecoveryCodesForUser(
  adminClient: SupabaseClient,
  params: {
    userId: string;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<string[]> {
  const { plaintextCodes, hashedCodes } = generateRecoveryCodes(10);

  // Replace previous unused recovery codes
  await adminClient
    .from("mfa_recovery_codes")
    .delete()
    .eq("user_id", params.userId)
    .is("used_at", null);

  const rows = hashedCodes.map((codeHash) => ({
    user_id: params.userId,
    code_hash: codeHash,
  }));

  await adminClient.from("mfa_recovery_codes").insert(rows);

  await recordMfaEvent(adminClient, {
    userId: params.userId,
    eventType: "RECOVERY_CODE_GENERATED",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
    metadata: { count: rows.length },
  });

  return plaintextCodes;
}

/**
 * Verifies and atomically invalidates a single-use recovery code.
 */
export async function consumeRecoveryCode(
  adminClient: SupabaseClient,
  params: {
    userId: string;
    rawCode: string;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<{ valid: boolean; error?: string }> {
  const normalized = normalizeRecoveryCode(params.rawCode);
  if (normalized.length < 8) {
    return { valid: false, error: "Invalid recovery code format." };
  }

  const codeHash = sha256Hex(normalized);
  const { data: match } = await adminClient
    .from("mfa_recovery_codes")
    .select("id")
    .eq("user_id", params.userId)
    .eq("code_hash", codeHash)
    .is("used_at", null)
    .maybeSingle();

  if (!match) {
    await recordMfaEvent(adminClient, {
      userId: params.userId,
      eventType: "VERIFICATION_FAILED",
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      metadata: { method: "RECOVERY_CODE" },
    });
    return { valid: false, error: "Recovery code is invalid or already used." };
  }

  const { data: consumed } = await adminClient
    .from("mfa_recovery_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("id", match.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle();

  if (!consumed) {
    return { valid: false, error: "Recovery code has already been used." };
  }

  await recordMfaEvent(adminClient, {
    userId: params.userId,
    eventType: "RECOVERY_CODE_USED",
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return { valid: true };
}

/**
 * Super Admin-authorized removal of legacy employee MFA factors.
 * Employee access no longer requires TOTP, so removal must not require reenrollment.
 */
export async function initiateAdminMfaReset(
  adminClient: SupabaseClient,
  params: {
    actorId: string;
    targetUserId: string;
    reason: string;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<{
  ok: boolean;
  deletedFactors: number;
  deletedPasskeys: number;
  error?: string;
}> {
  let deletedFactors = 0;
  let deletedPasskeys = 0;

  try {
    const { data: factorsData } =
      await adminClient.auth.admin.mfa.listFactors({
        userId: params.targetUserId,
      });

    for (const factor of factorsData?.factors ?? []) {
      await adminClient.auth.admin.mfa.deleteFactor({
        id: factor.id,
        userId: params.targetUserId,
      });
      deletedFactors++;
    }
  } catch (err) {
    return {
      ok: false,
      deletedFactors,
      deletedPasskeys,
      error:
        err instanceof Error
          ? err.message
          : "Failed to remove MFA factors from Supabase Auth.",
    };
  }

  const { data: removedPasskeys, error: passkeysError } = await adminClient
    .from("finance_passkeys")
    .delete()
    .eq("user_id", params.targetUserId)
    .select("id");
  if (passkeysError) {
    return {
      ok: false,
      deletedFactors,
      deletedPasskeys,
      error: "Authenticator factors were removed, but Finance passkeys could not be cleared.",
    };
  }
  deletedPasskeys = removedPasskeys?.length ?? 0;

  const { error: challengesError } = await adminClient
    .from("finance_passkey_challenges")
    .delete()
    .eq("user_id", params.targetUserId);
  if (challengesError) {
    return {
      ok: false,
      deletedFactors,
      deletedPasskeys,
      error: "Authenticator factors were removed, but Finance passkey challenges could not be cleared.",
    };
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .update({
      mfa_enabled: false,
      mfa_enrolled_at: null,
      mfa_verified_at: null,
      require_mfa_reset: false,
    })
    .eq("id", params.targetUserId);

  if (profileError) {
    return {
      ok: false,
      deletedFactors,
      deletedPasskeys,
      error: "MFA factors were removed, but the employee profile could not be updated.",
    };
  }

  const { error: recoveryCodesError } = await adminClient
    .from("mfa_recovery_codes")
    .delete()
    .eq("user_id", params.targetUserId);

  if (recoveryCodesError) {
    return {
      ok: false,
      deletedFactors,
      deletedPasskeys,
      error: "MFA factors were removed, but recovery codes could not be cleared.",
    };
  }

  await revokeAllUserSessions(adminClient, {
    userId: params.targetUserId,
    actorId: params.actorId,
    reason: "ADMIN_MFA_RESET",
  });

  await Promise.all([
    recordMfaEvent(adminClient, {
      userId: params.targetUserId,
      eventType: "ADMIN_MFA_RESET_COMPLETED",
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      metadata: {
        actor_id: params.actorId,
        deleted_factors: deletedFactors,
        deleted_passkeys: deletedPasskeys,
        reason: params.reason,
      },
    }),
    recordAuditLog(adminClient, {
      actorId: params.actorId,
      action: "EMPLOYEE_MFA_CLEARED",
      targetAccountId: params.targetUserId,
      targetResource: "auth.mfa_factors",
      newValue: {
        deleted_factors: deletedFactors,
        deleted_passkeys: deletedPasskeys,
        require_mfa_reset: false,
        reason: params.reason,
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    }),
  ]);

  return { ok: true, deletedFactors, deletedPasskeys };
}
