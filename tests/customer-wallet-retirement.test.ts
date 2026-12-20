import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  isAllowedOrigin: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: mocks.isAllowedOrigin,
}));

import { POST } from "@/app/api/portals/customer/wallet/deposits/route";

describe("retired customer wallet top-ups", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
  });

  it("rejects top-ups and directs authenticated customers to per-order payments", async () => {
    const request = new Request("https://app.example/api/portals/customer/wallet/deposits", {
      method: "POST",
      headers: { Origin: "https://app.example" },
    });

    const response = await POST(request);

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({
      error: "Wallet top-ups are no longer supported. Payments are made directly per order.",
    });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "CUSTOMER",
      requiredPermission: "customer:profile",
    });
  });
});
