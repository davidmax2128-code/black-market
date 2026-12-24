import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  isAllowedOrigin: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: vi.fn(async () => ({
    allowed: true,
    context: { userId: "customer-id", role: "CUSTOMER" },
  })),
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: mocks.isAllowedOrigin,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.from }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc: mocks.rpc }),
}));

import { POST } from "@/app/api/portals/customer/workspace/route";

const orderPayload = {
  action: "order",
  productId: "11111111-1111-4111-8111-111111111111",
  idempotencyKey: "33333333-3333-4333-8333-333333333333",
  serviceType: "exe-application",
  serviceDetails: {
    applicationName: "Desktop tool",
    applicationPurpose: "Automate a business workflow",
    operatingSystem: "Windows",
    requirements: "Import and export data",
    quantity: 2,
  },
};

function makeRequest(body: unknown) {
  return new Request("https://app.example/api/portals/customer/workspace", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://app.example",
    },
    body: JSON.stringify(body),
  });
}

describe("customer order to Worker project pipeline", () => {
  let phoneLookup: { data: { phone_number: string } | null; error: null };
  let productLookup: {
    data: { price_cents: number; is_published: boolean } | null;
    error: null;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    phoneLookup = { data: { phone_number: "+14155552671" }, error: null };
    productLookup = { data: { price_cents: 25_000, is_published: true }, error: null };
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.rpc.mockResolvedValue({
      data: "22222222-2222-4222-8222-222222222222",
      error: null,
    });
    mocks.from.mockImplementation((table: string) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        maybeSingle: vi.fn(async () =>
          table === "products" ? productLookup : phoneLookup
        ),
      };
      return query;
    });
  });

  it("creates the paid order through direct payment RPC", async () => {
    const response = await POST(makeRequest(orderPayload));
    const payload = (await response.json()) as { orderId: string };

    expect(response.status).toBe(201);
    expect(payload.orderId).toBe("22222222-2222-4222-8222-222222222222");
    expect(mocks.rpc).toHaveBeenCalledWith("create_customer_order_direct_payment", {
      p_product_id: orderPayload.productId,
      p_service_type: orderPayload.serviceType,
      p_service_details: orderPayload.serviceDetails,
      p_discount_cents: 0,
      p_idempotency_key: orderPayload.idempotencyKey,
    });
  });

  it("no longer requires a wallet balance for direct payment", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: "22222222-2222-4222-8222-222222222222",
      error: null,
    });
    const response = await POST(makeRequest(orderPayload));
    expect(response.status).toBe(201);
    expect(mocks.rpc).toHaveBeenCalledWith("create_customer_order_direct_payment", expect.any(Object));
  });

  it("rejects reusing an order key for different order details", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: {
        code: "P0001",
        message: "Idempotency key was already used for a different order request.",
      },
    });
    const response = await POST(makeRequest(orderPayload));
    const payload = (await response.json()) as { code: string };

    expect(response.status).toBe(409);
    expect(payload.code).toBe("ORDER_IDEMPOTENCY_KEY_REUSED");
  });

  it("requires a valid idempotency key before calling the order RPC", async () => {
    const payloadWithoutKey: Record<string, unknown> = { ...orderPayload };
    delete payloadWithoutKey.idempotencyKey;
    const response = await POST(makeRequest(payloadWithoutKey));

    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects scheduled delivery preferences", async () => {
    const response = await POST(
      makeRequest({
        ...orderPayload,
        serviceDetails: {
          ...orderPayload.serviceDetails,
          deliveryPreference: "SCHEDULED",
        },
      })
    );
    const payload = (await response.json()) as { error: string };

    expect(response.status).toBe(400);
    expect(payload.error).toContain("Standard or Express");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("requires a saved customer phone before calling the order RPC", async () => {
    phoneLookup = { data: null, error: null };
    const response = await POST(makeRequest(orderPayload));
    const payload = (await response.json()) as { code: string };

    expect(response.status).toBe(403);
    expect(payload.code).toBe("CUSTOMER_PHONE_REQUIRED");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("creates a free service order without charging the wallet", async () => {
    productLookup = {
      data: { price_cents: 0, is_published: true },
      error: null,
    };
    const response = await POST(makeRequest(orderPayload));
    const payload = (await response.json()) as { orderId: string };

    expect(response.status).toBe(201);
    expect(payload.orderId).toBe("22222222-2222-4222-8222-222222222222");
    expect(mocks.rpc).toHaveBeenCalledWith("create_customer_order_direct_payment", {
      p_product_id: orderPayload.productId,
      p_service_type: orderPayload.serviceType,
      p_service_details: orderPayload.serviceDetails,
      p_discount_cents: 0,
      p_idempotency_key: orderPayload.idempotencyKey,
    });
  });

  it("reports order processing service failures with a stable code", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "Function is unavailable." },
    });
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await POST(makeRequest(orderPayload));
      const payload = (await response.json()) as { code: string; error: string };

      expect(response.status).toBe(503);
      expect(payload.code).toBe("ORDER_PROCESSING_UNAVAILABLE");
      expect(payload.error).not.toContain("Function is unavailable");
    } finally {
      logError.mockRestore();
    }
  });
});
