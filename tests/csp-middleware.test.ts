import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  updateSessionAndEnforcePortals: vi.fn(),
}));

vi.mock("@/lib/supabase/middleware", () => ({
  updateSessionAndEnforcePortals: mocks.updateSessionAndEnforcePortals,
}));

import { middleware } from "@/middleware";

describe("CSP middleware", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://nexora-test.supabase.co");
    mocks.updateSessionAndEnforcePortals.mockImplementation(
      async (request: NextRequest) => NextResponse.next({ request })
    );
  });

  it("forwards a fresh nonce and returns the matching strict CSP policy", async () => {
    const response = await middleware(
      new NextRequest("https://nexora.example/customer", {
        headers: { "x-forwarded-proto": "https" },
      })
    );
    const policy = response.headers.get("Content-Security-Policy") ?? "";
    const forwardedRequest = mocks.updateSessionAndEnforcePortals.mock.calls[0][0] as NextRequest;
    const nonce = forwardedRequest.headers.get("x-nonce");

    expect(nonce).toBeTruthy();
    expect(policy).toContain(`'nonce-${nonce}'`);
    expect(policy).toContain("script-src-attr 'none'");
    expect(policy).toContain("img-src 'self' data: blob:");
    expect(policy).toContain("https://nexora-test.supabase.co");
    expect(policy).toContain("frame-ancestors 'none'");
  });
});
