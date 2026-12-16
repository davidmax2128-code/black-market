import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/portals/finance/wallet-deposits/review/route";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  isAllowedOrigin: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));

vi.mock("@/lib/auth/security-utils", () => ({
  getClientMetadata: () => ({ ipAddress: "127.0.0.1", userAgent: "Vitest" }),
  isAllowedOrigin: mocks.isAllowedOrigin,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));

function makeRequest(decision: string, transactionId = "decafbad-1234-4234-8234-0123456789ab") {
  return new Request("https://black-market.example/api/portals/finance/wallet-deposits/review", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "https://black-market.example" },
    body: JSON.stringify({ transactionId, decision }),
  });
}

describe("finance wallet deposit review route", () => {
  beforeEach(() => {
    mocks.requireApiAuth.mockReset().mockResolvedValue({
      allowed: true,
      context: { userId: "finance-user" },
    });
    mocks.isAllowedOrigin.mockReset().mockReturnValue(true);
    mocks.rpc.mockReset();
  });

  it("uses the Finance reconciliation permission and returns an atomic approval result", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{
        transaction_id: "decafbad-1234-4234-8234-0123456789ab",
        amount_cents: 12500,
        status: "COMPLETED",
      }],
      error: null,
    });

    const response = await POST(makeRequest("APPROVE"));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      transaction: { amountCents: 12500, status: "COMPLETED" },
    });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "FINANCE",
      requiredPermission: "finance:reconcile",
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "review_wallet_deposit",
      expect.objectContaining({
        p_decision: "APPROVE",
        p_actor_id: "finance-user",
      })
    );
  });

  it("rejects malformed input and cross-origin requests without calling the RPC", async () => {
    const malformedResponse = await POST(makeRequest("APPROVE", "not-a-uuid"));
    expect(malformedResponse.status).toBe(400);

    mocks.isAllowedOrigin.mockReturnValue(false);
    const originResponse = await POST(makeRequest("REJECT"));
    expect(originResponse.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects a second or concurrent approval when the locked row is no longer pending", async () => {
    let completed = false;
    mocks.rpc.mockImplementation(async () => {
      if (completed) {
        return { data: null, error: { code: "P0001", message: "not pending" } };
      }
      completed = true;
      return {
        data: [{
          transaction_id: "decafbad-1234-4234-8234-0123456789ab",
          amount_cents: 12500,
          status: "COMPLETED",
        }],
        error: null,
      };
    });

    const [first, second] = await Promise.all([
      POST(makeRequest("APPROVE")),
      POST(makeRequest("APPROVE")),
    ]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});
