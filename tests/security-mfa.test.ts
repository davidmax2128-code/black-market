import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { InMemorySupabaseMock, buildAuthContext } from "./helpers/mock-supabase";
import { resetRateLimitForTests } from "@/lib/auth/security-utils";

vi.mock("server-only", () => ({}));

const mfaState = {
  db: new InMemorySupabaseMock(),
  authContext: buildAuthContext({
    userId: "staff-1",
    role: "ADMIN",
    aal: "aal1",
    hasVerifiedTotpFactor: false,
  }),
  verifyShouldFail: false,
  challengeShouldFail: false,
  factorsList: [{ id: "factor-1", status: "verified" }] as Array<{
    id: string;
    status: string;
  }>,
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
          error: null,
        }),
        unenroll: async () => ({ error: null }),
        enroll: async () => ({
          data: {
            id: "factor-new-1",
            totp: {
              uri: "otpauth://totp/NEXORA:staff-1?secret=JBSWY3DPEHPK3PXP&issuer=NEXORA",
              secret: "JBSWY3DPEHPK3PXP",
            },
          },
          error: null,
        }),
        challenge: async () =>
          mfaState.challengeShouldFail
            ? { data: null, error: { message: "Challenge expired" } }
            : { data: { id: "chal-1" }, error: null },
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

describe("MODULE 12 — MANDATORY TOTP MFA & SESSION SECURITY", () => {
  beforeEach(() => {
    mfaState.db = new InMemorySupabaseMock();
    mfaState.verifyShouldFail = false;
    mfaState.challengeShouldFail = false;
    mfaState.factorsList = [{ id: "factor-1", status: "verified" }];
    resetRateLimitForTests();
    mfaState.db.tables.profiles.push({
      id: "staff-1",
      email: "admin@nexoradigital.studio",
      account_status: "ACTIVE",
      mfa_enabled: false,
    });
  });

  it("enforces staff AAL2 and denies staff access at AAL1 or missing MFA factor", () => {
    const missingMfaStaff = buildAuthContext({
      role: "WORKER",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
    });
    const d1 = evaluateAuthorization(missingMfaStaff, { portal: "WORKER" });
    expect(d1.allowed).toBe(false);
    if (!d1.allowed) expect(d1.code).toBe("MFA_ENROLLMENT_REQUIRED");

    const aal1Staff = buildAuthContext({
      role: "FINANCE",
      aal: "aal1",
      hasVerifiedTotpFactor: true,
    });
    const d2 = evaluateAuthorization(aal1Staff, { portal: "FINANCE" });
    expect(d2.allowed).toBe(false);
    if (!d2.allowed) expect(d2.code).toBe("MFA_VERIFICATION_REQUIRED");

    const aal2Staff = buildAuthContext({
      role: "FINANCE",
      aal: "aal2",
      hasVerifiedTotpFactor: true,
    });
    const d3 = evaluateAuthorization(aal2Staff, { portal: "FINANCE" });
    expect(d3.allowed).toBe(true);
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

  it("handles correct code, incorrect code, expired challenge, and missing MFA factor", async () => {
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

  it("supports single-use MFA recovery codes and Super Admin MFA reset + session revocation", async () => {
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

    const resetRes = await initiateAdminMfaReset(adminClient, {
      actorId: "sa-1",
      targetUserId: "staff-1",
      reason: "Device lost",
    });
    expect(resetRes.ok).toBe(true);
    expect(resetRes.deletedFactors).toBe(1);
    expect(mfaState.db.tables.active_sessions[0].revoked_at).toBeTruthy();

    await revokeSingleSession(adminClient, {
      sessionId: "sess-rev-1",
      actorId: "sa-1",
    });
    expect(
      evaluateAuthorization(null, { portal: "ADMIN" }, "SESSION_REVOKED")
    ).toMatchObject({ allowed: false, status: 401, code: "SESSION_REVOKED" });
    expect(typeof validateAndTouchSession).toBe("function");
  });
});
