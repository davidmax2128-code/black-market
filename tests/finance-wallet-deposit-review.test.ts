import { beforeEach, describe, expect, it, vi } from "vitest";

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

import { POST } from "@/app/api/portals/finance/wallet-deposits/review/route";

function makeRequest(origin = "https://black-market.example") {
  return new Request("https://black-market.example/api/portals/finance/wallet-deposits/review", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin,
    },
  });
}

describe("retired finance wallet deposit review route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "finance-user" },
    });
    mocks.isAllowedOrigin.mockReturnValue(true);
  });

  it("rejects legacy wallet deposits and directs Finance to per-order payments", async () => {
    const response = await POST(makeRequest());

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({
      error: "Wallet deposits are retired. Customer payments are submitted and reviewed directly per order.",
      code: "WALLET_DEPOSITS_RETIRED",
    });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "FINANCE",
      requiredPermission: "finance:reconcile",
    });
  });

  it("rejects cross-origin calls and unauthorized callers", async () => {
    mocks.isAllowedOrigin.mockReturnValueOnce(false);
    const crossOrigin = await POST(makeRequest("https://attacker.example"));
    expect(crossOrigin.status).toBe(403);

    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: false,
      status: 403,
      code: "FORBIDDEN_PERMISSION",
      message: "Missing Finance permission.",
    });
    const unauthorized = await POST(makeRequest());
    expect(unauthorized.status).toBe(403);
  });
});
