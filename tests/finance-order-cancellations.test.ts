import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  isAllowedOrigin: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: mocks.isAllowedOrigin,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));

import { POST as reviewCancellation } from "@/app/api/portals/finance/order-cancellations/review/route";

const requestId = "22222222-2222-4222-8222-222222222222";

describe("finance order cancellation review", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "finance-id", role: "FINANCE" },
    });
    mocks.isAllowedOrigin.mockReturnValue(true);
  });

  it("does not expose database internals when cancellation review fails", async () => {
    mocks.rpc.mockResolvedValue({
      data: null,
      error: {
        code: "42702",
        message: 'column reference "status" is ambiguous',
      },
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const response = await reviewCancellation(
        new Request("https://app.example/api/portals/finance/order-cancellations/review", {
          method: "POST",
          headers: {
            Origin: "https://app.example",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ requestId, decision: "APPROVE" }),
        })
      );
      const payload = await response.json();

      expect(response.status).toBe(500);
      expect(payload.error).toBe("The request could not be completed.");
      expect(payload.error).not.toContain("status");
    } finally {
      consoleError.mockRestore();
    }
  });
});
