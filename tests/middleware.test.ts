import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  role: "FINANCE",
  hasFinancePasskey: false,
  adminSession: {
    aal_level: "aal2",
    passkey_verified_at: "2026-12-13T00:00:00.000Z",
  },
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => {
    const user = {
      id: "finance-1",
      email: "finance@example.com",
    };
    const tableResults: Record<string, unknown> = {
      user_roles: { role: mockState.role },
      profiles: {
        account_status: "ACTIVE",
        require_mfa_reset: false,
        require_account_recovery: false,
      },
      finance_passkeys: mockState.hasFinancePasskey
        ? { id: "passkey-1" }
        : null,
      active_sessions: null,
    };

    return {
      auth: {
        getUser: async () => ({ data: { user } }),
        mfa: {
          getAuthenticatorAssuranceLevel: async () => ({
            data: { currentLevel: "aal1" },
          }),
          listFactors: async () => ({ data: { totp: [] } }),
        },
      },
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          limit: () => query,
          is: () => query,
          gt: () => query,
          maybeSingle: async () => ({
            data: tableResults[table],
            error:
              table === "active_sessions"
                ? { message: "permission denied" }
                : null,
          }),
        };
        return query;
      },
    };
  },
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        gt: () => query,
        maybeSingle: async () => ({
          data: table === "active_sessions" ? mockState.adminSession : null,
          error: null,
        }),
      };
      return query;
    },
  }),
}));

vi.mock("@/lib/supabase/config", () => ({
  getSupabasePublicKey: () => "mock-anon-key",
}));

import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { updateSessionAndEnforcePortals } from "@/lib/supabase/middleware";

describe("Finance middleware routing", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
    mockState.role = "FINANCE";
    mockState.hasFinancePasskey = false;
  });

  it("allows Finance passkey enrollment instead of redirecting to TOTP enrollment", async () => {
    const request = new NextRequest(
      "https://example.com/auth/passkey/enroll?portal=FINANCE"
    );

    const response = await updateSessionAndEnforcePortals(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("sends Finance MFA URLs to passkey enrollment when no passkey exists", async () => {
    const request = new NextRequest(
      "https://example.com/auth/mfa/enroll?portal=FINANCE"
    );

    const response = await updateSessionAndEnforcePortals(request);

    expect(response.headers.get("location")).toBe(
      "https://example.com/auth/passkey/enroll?portal=FINANCE"
    );
  });

  it("sends Finance MFA URLs to passkey verification when a passkey exists", async () => {
    mockState.hasFinancePasskey = true;
    const request = new NextRequest(
      "https://example.com/auth/mfa/enroll?portal=FINANCE"
    );

    const response = await updateSessionAndEnforcePortals(request);

    expect(response.headers.get("location")).toBe(
      "https://example.com/auth/passkey/verify?next=%2Ffinance"
    );
  });

  it("uses the service-role client to verify an enrolled Finance session", async () => {
    mockState.hasFinancePasskey = true;
    const request = new NextRequest("https://example.com/finance", {
      headers: { cookie: "nexora_sid=finance-session-token" },
    });

    const response = await updateSessionAndEnforcePortals(request);

    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("marks middleware-managed pages and API responses as private and non-cacheable", async () => {
    const request = new NextRequest("https://example.com/api/portals/finance/dashboard");

    const response = await middleware(request);

    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0, must-revalidate"
    );
  });
});
