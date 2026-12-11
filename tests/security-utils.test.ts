import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAllowedOrigins,
  getAppUrl,
  isAllowedOrigin,
} from "@/lib/auth/security-utils";
import { getSupabasePublicKey } from "@/lib/supabase/config";

describe("production environment compatibility", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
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

  it("accepts Supabase's configured publishable-key variable", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");

    expect(getSupabasePublicKey()).toBe("sb_publishable_test");
  });
});
