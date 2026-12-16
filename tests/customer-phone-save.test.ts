import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: vi.fn(async () => ({
    allowed: true,
    context: { userId: "customer-1" },
  })),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));

import { POST } from "@/app/api/portals/customer/profile/route";

const url = "https://app.example/api/portals/customer/profile";

function makeRequest(body: unknown, origin = "https://app.example") {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("customer phone save API", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example");
    mocks.rpc.mockReset();
  });

  it("rejects cross-origin phone saves", async () => {
    const response = await POST(
      makeRequest(
        { action: "save_phone", phoneNumber: "+14155552671" },
        "https://attacker.example"
      )
    );

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid numbers without calling the save RPC", async () => {
    const response = await POST(
      makeRequest({ action: "save_phone", phoneNumber: "555" })
    );

    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("saves a normalized international number without SMS verification", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ phone_number: "+14155552671", phone_verified_at: null }],
      error: null,
    });

    const response = await POST(
      makeRequest({ action: "save_phone", phoneNumber: "+1 (415) 555-2671" })
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("save_customer_phone", {
      p_customer_id: "customer-1",
      p_phone_number: "+14155552671",
    });
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      status: "SAVED",
    });
  });
});
