import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { InMemorySupabaseMock, buildAuthContext } from "./helpers/mock-supabase";

const sessionState = vi.hoisted(() => ({
  db: null as unknown,
  cookieValue: "raw-session-token" as string | null,
  cookieReadError: null as string | null,
  cookieSet: vi.fn(),
  user: {
    id: "session-user",
    email: "customer@example.com",
    user_metadata: {},
    created_at: new Date().toISOString(),
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => {
    if (sessionState.cookieReadError) {
      throw new Error(sessionState.cookieReadError);
    }
    return {
      get: (name: string) =>
        name === "nexora_sid" && sessionState.cookieValue
          ? { value: sessionState.cookieValue }
          : undefined,
      set: sessionState.cookieSet,
    };
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => sessionState.db,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      getUser: async () => ({
        data: { user: sessionState.user },
        error: null,
      }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: "aal1" },
          error: null,
        }),
        listFactors: async () => ({
          data: { totp: [] },
          error: null,
        }),
      },
    },
  }),
}));

import {
  getAuthContext,
  registerActiveSession,
  validateAndTouchSession,
} from "@/lib/auth/session";
import { evaluateAuthorization } from "@/lib/auth/guards";
import { sha256Hex } from "@/lib/auth/security-utils";

const USER_ID = "session-user";
const SESSION_TOKEN = "raw-session-token";

function getDb(): InMemorySupabaseMock {
  return sessionState.db as InMemorySupabaseMock;
}

function getAdminClient(): SupabaseClient {
  return getDb() as unknown as SupabaseClient;
}

async function seedActiveSession(overrides: Record<string, unknown> = {}) {
  await getDb().from("active_sessions").insert({
    id: "active-session-1",
    user_id: USER_ID,
    session_token_hash: sha256Hex(SESSION_TOKEN),
    portal: "CUSTOMER",
    revoked_at: null,
    idle_timeout_at: new Date(Date.now() + 60_000).toISOString(),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    mfa_verified_at: null,
    aal_level: "aal1",
    passkey_verified_at: null,
    ...overrides,
  });
}

function seedProfile() {
  getDb().tables.profiles.push({
    id: USER_ID,
    email: "customer@example.com",
    full_name: "Test Customer",
    avatar_url: null,
    account_status: "ACTIVE",
    mfa_enabled: false,
    mfa_enrolled_at: null,
    mfa_verified_at: null,
    require_mfa_reset: false,
    require_account_recovery: false,
    last_login_at: null,
    last_login_portal: null,
    created_at: new Date().toISOString(),
  });
}

describe("custom auth session enforcement", () => {
  beforeEach(() => {
    sessionState.db = new InMemorySupabaseMock();
    sessionState.cookieValue = SESSION_TOKEN;
    sessionState.cookieReadError = null;
    sessionState.cookieSet.mockReset();
    seedProfile();
  });

  it("accepts a present, active session and touches it", async () => {
    await seedActiveSession();

    const result = await validateAndTouchSession(getAdminClient(), USER_ID);

    expect(result).toMatchObject({
      valid: true,
      sessionId: "active-session-1",
      aalLevel: "aal1",
    });
  });

  it("rejects a missing session cookie or database row", async () => {
    sessionState.cookieValue = null;
    await expect(
      validateAndTouchSession(getAdminClient(), USER_ID)
    ).resolves.toMatchObject({ valid: false, reason: "NOT_FOUND" });

    sessionState.cookieValue = SESSION_TOKEN;
    await expect(
      validateAndTouchSession(getAdminClient(), USER_ID)
    ).resolves.toMatchObject({ valid: false, reason: "NOT_FOUND" });
  });

  it("surfaces active-session database errors instead of accepting the session", async () => {
    getDb().queryErrors.active_sessions = { message: "database unavailable" };

    await expect(
      validateAndTouchSession(getAdminClient(), USER_ID)
    ).rejects.toThrow("Could not verify active session: database unavailable");
  });

  it("rejects sessions whose absolute or idle expiration has passed", async () => {
    await seedActiveSession({
      expires_at: new Date(Date.now() - 1_000).toISOString(),
    });

    await expect(
      validateAndTouchSession(getAdminClient(), USER_ID)
    ).resolves.toMatchObject({ valid: false, reason: "ABSOLUTE_EXPIRED" });
  });

  it("does not issue the session cookie when session insertion fails", async () => {
    getDb().queryErrors.active_sessions = { message: "insert failed" };

    await expect(
      registerActiveSession(getAdminClient(), {
        userId: USER_ID,
        portal: "CUSTOMER",
        aalLevel: "aal1",
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      })
    ).rejects.toThrow("Could not register active session: insert failed");

    expect(sessionState.cookieSet).not.toHaveBeenCalled();
  });

  it("rejects missing profile or role rows and fails on profile/role query errors", async () => {
    await seedActiveSession();

    await expect(getAuthContext()).resolves.toMatchObject({
      context: null,
      invalidReason: "UNAUTHENTICATED",
    });

    getDb().tables.user_roles.push({ user_id: USER_ID, role: "CUSTOMER" });
    getDb().tables.profiles.splice(0);
    await expect(getAuthContext()).resolves.toMatchObject({
      context: null,
      invalidReason: "UNAUTHENTICATED",
    });

    seedProfile();
    getDb().queryErrors.profiles = { message: "profile query failed" };
    await expect(getAuthContext()).rejects.toThrow(
      "Could not verify account profile: profile query failed"
    );

    delete getDb().queryErrors.profiles;
    getDb().queryErrors.user_roles = { message: "role query failed" };
    await expect(getAuthContext()).rejects.toThrow(
      "Could not verify account role: role query failed"
    );
  });

  it("denies a customer role on a staff portal", () => {
    const decision = evaluateAuthorization(
      buildAuthContext({ role: "CUSTOMER" }),
      { portal: "SUPER_ADMIN" }
    );

    expect(decision).toMatchObject({
      allowed: false,
      status: 403,
      code: "FORBIDDEN_PORTAL",
    });
  });

  it("fails closed when the session cookie store cannot be read", async () => {
    sessionState.cookieReadError = "request cookie store unavailable";

    await expect(
      validateAndTouchSession(getAdminClient(), USER_ID)
    ).rejects.toThrow("request cookie store unavailable");
  });
});
