import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit } from "@/lib/auth/security-utils";
import {
  getAllowedOrigins,
  getAppUrl,
  isAllowedOrigin,
} from "@/lib/auth/security-utils";
import { getSupabasePublicKey } from "@/lib/supabase/config";

const { mockRpc } = vi.hoisted(() => ({ mockRpc: vi.fn() }));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mockRpc }),
}));

describe("production environment compatibility", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    mockRpc.mockReset();
  });

  it("allows the configured canonical site origin when APP_URL is absent", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv(
      "NEXT_PUBLIC_SITE_URL",
      "https://nexora-digital-studio-five.vercel.app/"
    );
    vi.stubEnv("ALLOWED_ORIGINS", "");

    const request = new Request(
      "https://nexora-digital-studio-five.vercel.app/api/auth/oauth",
      {
        method: "POST",
        headers: {
          origin: "https://nexora-digital-studio-five.vercel.app",
        },
      }
    );

    expect(getAllowedOrigins()).toContain(
      "https://nexora-digital-studio-five.vercel.app"
    );
    expect(isAllowedOrigin(request)).toBe(true);
    expect(
      isAllowedOrigin(
        new Request("https://nexora-digital-studio-five.vercel.app/api/auth/oauth", {
          method: "POST",
          headers: { origin: "https://attacker.example" },
        })
      )
    ).toBe(false);
    expect(getAppUrl()).toBe(
      "https://nexora-digital-studio-five.vercel.app"
    );
  });

  it("allows the current Vercel deployment origin when canonical URLs are absent", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("VERCEL_URL", "nexora-preview.vercel.app");
    vi.stubEnv("ALLOWED_ORIGINS", "");

    const request = new Request(
      "https://nexora-preview.vercel.app/api/admin/exports",
      {
        method: "POST",
        headers: { origin: "https://nexora-preview.vercel.app" },
      }
    );

    expect(getAllowedOrigins()).toContain("https://nexora-preview.vercel.app");
    expect(isAllowedOrigin(request)).toBe(true);
    expect(
      isAllowedOrigin(
        new Request("https://nexora-preview.vercel.app/api/admin/exports", {
          method: "POST",
          headers: { origin: "https://attacker.example" },
        })
      )
    ).toBe(false);
  });

  it("accepts Supabase's configured publishable-key variable", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");

    expect(getSupabasePublicKey()).toBe("sb_publishable_test");
  });

  it("uses the distributed rate-limit RPC with a hashed key", async () => {
    mockRpc.mockResolvedValue({
      data: [{ allowed: true, remaining: 2, retry_after_seconds: 0 }],
      error: null,
    });

    await expect(checkRateLimit("login:203.0.113.1:user@example.com", 3, 60_000))
      .resolves.toEqual({
        allowed: true,
        remaining: 2,
        retryAfterSeconds: 0,
      });

    expect(mockRpc).toHaveBeenCalledWith(
      "consume_api_rate_limit",
      expect.objectContaining({
        p_max_attempts: 3,
        p_window_ms: 60_000,
      })
    );
    expect(mockRpc.mock.calls[0][1].p_key_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(mockRpc.mock.calls[0][1].p_key_hash).not.toContain("203.0.113.1");
  });

  it("fails closed when the distributed rate-limit store is unavailable", async () => {
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: "NETWORK_ERROR" },
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(checkRateLimit("login:user", 3, 60_000)).rejects.toThrow(
      "Rate-limit service is unavailable."
    );
  });
});
