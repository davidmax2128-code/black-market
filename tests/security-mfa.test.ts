import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { InMemorySupabaseMock, buildAuthContext } from "./helpers/mock-supabase";
import { resetRateLimitForTests } from "@/lib/auth/security-utils";

vi.mock("server-only", () => ({}));

const SUPER_ADMIN_EMAIL = "super.admin@example.com";
const mfaState = {
  db: new InMemorySupabaseMock(),
  authContext: buildAuthContext({
    userId: "sa-1",
    email: SUPER_ADMIN_EMAIL,
    role: "SUPER_ADMIN",
    aal: "aal1",
    hasVerifiedTotpFactor: false,
  }),
  verifyShouldFail: false,
  challengeShouldFail: false,
  enrollmentFriendlyNames: [] as string[],
  factorsList: [] as Array<{
    id: string;
    status: string;
  }>,
  factorsListError: null as { message: string } | null,
  enrollmentChallengeCount: 0,
};

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => mfaState.db as unknown as SupabaseClient,
}));

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...actual,
    getAuthContext: async () => ({ context: mfaState.authContext }),
    upgradeActiveSessionToAal2: async () => {},
  };
});

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      mfa: {
        listFactors: async () => ({
          data: { totp: mfaState.factorsList },
          error: mfaState.factorsListError,
        }),
        unenroll: async () => ({ error: null }),
        enroll: async (options: { friendlyName?: string }) => {
          mfaState.enrollmentFriendlyNames.push(options.friendlyName ?? "");
          return {
            data: {
              id: "factor-new-1",
              totp: {
                uri: "otpauth://totp/Black%20Market:staff-1?secret=JBSWY3DPEHPK3PXP&issuer=Black%20Market",
                secret: "JBSWY3DPEHPK3PXP",
              },
            },
            error: null,
          };
        },
        challenge: async () => {
          mfaState.enrollmentChallengeCount += 1;
          return mfaState.challengeShouldFail
            ? { data: null, error: { message: "Challenge expired" } }
            : { data: { id: "chal-1" }, error: null };
        },
        verify: async () =>
          mfaState.verifyShouldFail
            ? { error: { message: "Invalid TOTP token" } }
            : { error: null },
      },
    },
  }),
}));

import { evaluateAuthorization } from "@/lib/auth/guards";
import { POST as enrollPost } from "@/app/api/auth/mfa/enroll/route";
import { POST as verifyPost } from "@/app/api/auth/mfa/verify/route";
import {
  consumeRecoveryCode,
  initiateAdminMfaReset,
  issueRecoveryCodesForUser,
} from "@/lib/auth/mfa";
import { revokeSingleSession, validateAndTouchSession } from "@/lib/auth/session";
import { sha256Hex } from "@/lib/auth/security-utils";

describe("MODULE 12 — SUPER ADMIN TOTP & SESSION SECURITY", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-role-key";
    process.env.SUPER_ADMIN_EMAIL = SUPER_ADMIN_EMAIL;
    mfaState.db = new InMemorySupabaseMock();
    mfaState.authContext = buildAuthContext({
      userId: "sa-1",
      email: SUPER_ADMIN_EMAIL,
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
    });
    mfaState.verifyShouldFail = false;
    mfaState.challengeShouldFail = false;
    mfaState.enrollmentFriendlyNames = [];
    mfaState.factorsList = [];
    mfaState.factorsListError = null;
    mfaState.enrollmentChallengeCount = 0;
    resetRateLimitForTests();
    mfaState.db.tables.profiles.push({
      id: "staff-1",
      email: "admin@nexoradigital.studio",
      account_status: "ACTIVE",
      mfa_enabled: false,
    });
  });

  it("requires enrolled TOTP and AAL2 for staff but not Workers", () => {
    const missingMfaStaff = buildAuthContext({
      role: "WORKER",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      requireMfaReset: true,
    });
    const d1 = evaluateAuthorization(missingMfaStaff, { portal: "WORKER" });
    expect(d1).toMatchObject({ allowed: true });

    const adminAtAal1 = buildAuthContext({
      email: SUPER_ADMIN_EMAIL,
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      requireMfaReset: true,
    });
    expect(evaluateAuthorization(adminAtAal1, { portal: "SUPER_ADMIN" })).toMatchObject({
      allowed: false,
      code: "MFA_ENROLLMENT_REQUIRED",
    });

    const adminWithMfaAtAal1 = buildAuthContext({
      email: SUPER_ADMIN_EMAIL,
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: true,
    });
    expect(
      evaluateAuthorization(adminWithMfaAtAal1, { portal: "SUPER_ADMIN" })
    ).toMatchObject({ allowed: false, code: "MFA_VERIFICATION_REQUIRED" });

    const superAdminWithoutMfa = buildAuthContext({
      email: SUPER_ADMIN_EMAIL,
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
    });
    const d2 = evaluateAuthorization(superAdminWithoutMfa, {
      portal: "SUPER_ADMIN",
    });
    expect(d2.allowed).toBe(false);
    if (!d2.allowed) expect(d2.code).toBe("MFA_ENROLLMENT_REQUIRED");

    const superAdminWithMfa = buildAuthContext({
      email: SUPER_ADMIN_EMAIL,
      role: "SUPER_ADMIN",
      aal: "aal2",
      hasVerifiedTotpFactor: true,
    });
    const d3 = evaluateAuthorization(superAdminWithMfa, {
      portal: "SUPER_ADMIN",
    });
    expect(d3.allowed).toBe(true);
  });

  it("blocks Worker TOTP enrollment while allowing Admin enrollment", async () => {
    mfaState.authContext = buildAuthContext({
      userId: "worker-1",
      role: "WORKER",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
    });

    const enrollRes = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );
    expect(enrollRes.status).toBe(403);
    expect(await enrollRes.json()).toMatchObject({
      code: "WORKER_MFA_DISABLED",
    });
    const verifyRes = await verifyPost(
      new Request("http://localhost:3000/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "totp", code: "123456" }),
      })
    );
    expect(verifyRes.status).toBe(403);
    expect(await verifyRes.json()).toMatchObject({
      code: "WORKER_MFA_DISABLED",
    });

    mfaState.authContext = buildAuthContext({
      userId: "admin-1",
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
    });
    const adminEnrollRes = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );
    expect(adminEnrollRes.status).toBe(200);

    mfaState.authContext = buildAuthContext({
      userId: "finance-1",
      role: "FINANCE",
      aal: "aal1",
      hasVerifiedTotpFactor: true,
    });
    const financeEnrollRes = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );
    expect(financeEnrollRes.status).toBe(403);
    expect(await financeEnrollRes.json()).toMatchObject({
      code: "FINANCE_PASSKEY_REQUIRED",
    });

    const financeVerifyRes = await verifyPost(
      new Request("http://localhost:3000/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "totp", code: "123456" }),
      })
    );
    expect(financeVerifyRes.status).toBe(403);
    expect(await financeVerifyRes.json()).toMatchObject({
      code: "FINANCE_PASSKEY_REQUIRED",
    });
  });

  it("completes first-time MFA enrollment with QR, secret, and hashed single-use recovery codes", async () => {
    const startReq = new Request("http://localhost:3000/api/auth/mfa/enroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start" }),
    });
    const startRes = await enrollPost(startReq);
    expect(startRes.status).toBe(200);
    const startJson = await startRes.json();
    expect(startJson.qrCodeDataUrl).toContain("data:image/png;base64");
    expect(startJson.secret).toBe("JBSWY3DPEHPK3PXP");

    const retryRes = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );
    expect(retryRes.status).toBe(200);
    expect(mfaState.enrollmentFriendlyNames).toHaveLength(2);
    expect(new Set(mfaState.enrollmentFriendlyNames).size).toBe(2);

    const verifyReq = new Request("http://localhost:3000/api/auth/mfa/enroll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify",
        factorId: startJson.factorId,
        code: "123456",
      }),
    });
    const verifyRes = await enrollPost(verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifyJson = await verifyRes.json();
    expect(verifyJson.recoveryCodes).toHaveLength(10);
    // Only hashes stored in DB, never plaintext
    expect(mfaState.db.tables.mfa_recovery_codes).toHaveLength(10);
    for (const row of mfaState.db.tables.mfa_recovery_codes) {
      expect(verifyJson.recoveryCodes).not.toContain(row.code_hash);
    }
  });

  it("requires recent AAL2 verification before adding another verified TOTP factor", async () => {
    mfaState.authContext = buildAuthContext({
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: true,
    });
    mfaState.factorsList = [{ id: "factor-existing", status: "verified" }];

    const blockedResponse = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );
    expect(blockedResponse.status).toBe(403);
    expect(await blockedResponse.json()).toMatchObject({
      code: "MFA_STEPUP_REQUIRED",
    });
    expect(mfaState.enrollmentFriendlyNames).toHaveLength(0);

    mfaState.authContext = buildAuthContext({
      role: "SUPER_ADMIN",
      aal: "aal2",
      hasVerifiedTotpFactor: true,
      mfaVerifiedAt: new Date().toISOString(),
    });
    const allowedResponse = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );
    expect(allowedResponse.status).toBe(200);
    expect(mfaState.enrollmentFriendlyNames).toHaveLength(1);
  });

  it("does not start enrollment when the existing MFA factor check fails", async () => {
    mfaState.factorsListError = { message: "MFA service unavailable" };

    const response = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start" }),
      })
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: "MFA_FACTOR_CHECK_FAILED",
    });
    expect(mfaState.enrollmentFriendlyNames).toHaveLength(0);
  });

  it("does not verify a pending factor from an AAL1 session that already has MFA", async () => {
    mfaState.authContext = buildAuthContext({
      role: "SUPER_ADMIN",
      aal: "aal1",
      hasVerifiedTotpFactor: true,
    });

    const response = await enrollPost(
      new Request("http://localhost:3000/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          factorId: "factor-pending",
          code: "123456",
        }),
      })
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "MFA_STEPUP_REQUIRED",
    });
    expect(mfaState.enrollmentChallengeCount).toBe(0);
  });

  it("handles correct code, incorrect code, expired challenge, and missing MFA factor", async () => {
    mfaState.factorsList = [{ id: "factor-1", status: "verified" }];

    // Correct code
    const okRes = await verifyPost(
      new Request("http://localhost:3000/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "totp", code: "654321" }),
      })
    );
    expect(okRes.status).toBe(200);

    // Incorrect code
    mfaState.verifyShouldFail = true;
    const badRes = await verifyPost(
      new Request("http://localhost:3000/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "totp", code: "000000" }),
      })
    );
    expect(badRes.status).toBe(401);

    // Expired challenge
    mfaState.verifyShouldFail = false;
    mfaState.challengeShouldFail = true;
    const expRes = await verifyPost(
      new Request("http://localhost:3000/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "totp", code: "654321" }),
      })
    );
    expect(expRes.status).toBe(400);

    // Missing MFA factor
    mfaState.challengeShouldFail = false;
    mfaState.factorsList = [];
    const missingRes = await verifyPost(
      new Request("http://localhost:3000/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "totp", code: "654321" }),
      })
    );
    expect(missingRes.status).toBe(403);
  });

  it("supports recovery codes and Super Admin removal of legacy employee MFA", async () => {
    const adminClient = mfaState.db as unknown as SupabaseClient;
    const codes = await issueRecoveryCodesForUser(adminClient, {
      userId: "staff-1",
    });

    const firstUse = await consumeRecoveryCode(adminClient, {
      userId: "staff-1",
      rawCode: codes[0],
    });
    expect(firstUse.valid).toBe(true);

    // Single-use: second attempt with same code fails
    const secondUse = await consumeRecoveryCode(adminClient, {
      userId: "staff-1",
      rawCode: codes[0],
    });
    expect(secondUse.valid).toBe(false);

    // Super Admin MFA reset removes factors & revokes sessions
    mfaState.db.existingFactorsByUser.set("staff-1", [{ id: "factor-1" }]);
    mfaState.db.tables.active_sessions.push({
      id: "sess-rev-1",
      user_id: "staff-1",
      session_token_hash: sha256Hex("raw-session-token"),
      revoked_at: null,
      idle_timeout_at: new Date(Date.now() + 60_000).toISOString(),
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    });
    mfaState.db.tables.finance_passkeys.push({
      id: "finance-passkey-1",
      user_id: "staff-1",
      credential_id: "credential-1",
    });

    const resetRes = await initiateAdminMfaReset(adminClient, {
      actorId: "sa-1",
      targetUserId: "staff-1",
      reason: "Device lost",
    });
    expect(resetRes.ok).toBe(true);
    expect(resetRes.deletedFactors).toBe(1);
    expect(mfaState.db.tables.finance_passkeys).toHaveLength(0);
    expect(mfaState.db.tables.active_sessions[0].revoked_at).toBeTruthy();
    expect(mfaState.db.tables.profiles[0].require_mfa_reset).toBe(false);

    await revokeSingleSession(adminClient, {
      sessionId: "sess-rev-1",
      actorId: "sa-1",
    });
    expect(
      evaluateAuthorization(null, { portal: "SUPER_ADMIN" }, "SESSION_REVOKED")
    ).toMatchObject({ allowed: false, status: 401, code: "SESSION_REVOKED" });
    expect(typeof validateAndTouchSession).toBe("function");
  });
});
