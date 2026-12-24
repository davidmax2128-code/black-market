import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  requireApiAuth: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.from }),
}));

import { GET } from "@/app/api/portals/customer/workspace/route";

const orderId = "11111111-1111-4111-8111-111111111111";

function makeRequest(url: string) {
  return new Request(url);
}

describe("customer workspace order details", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
    mocks.from.mockImplementation((table: string) => {
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        order: vi.fn(() => builder),
        limit: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => ({
          data:
            table === "orders"
              ? { id: orderId }
              : table === "order_ratings"
                ? { order_id: orderId, rating: 5, comment: "Great" }
                : null,
          error: null,
        })),
        then: (
          resolve: (value: { data: unknown[]; error: null }) => unknown,
          reject: (reason: unknown) => unknown
        ) =>
          Promise.resolve({
            data:
              table === "order_status_history"
                ? [{ id: "history-id", order_id: orderId, status: "PAID" }]
                : table === "order_messages"
                ? [{
                    id: "message-id",
                    order_id: orderId,
                    sender_id: "customer-id",
                    message: "Update",
                  }]
                  : table === "order_files"
                    ? [{ id: "file-id", order_id: orderId, file_name: "brief.pdf" }]
                    : [],
            error: null,
          }).then(resolve, reject),
      };
      return builder;
    });
  });

  it("loads detail records only after confirming customer ownership", async () => {
    const response = await GET(
      makeRequest(
        `https://studio.example/api/portals/customer/workspace?orderId=${orderId}`
      )
    );
    const payload = (await response.json()) as {
      orderHistory: unknown[];
      orderMessages: Array<{ sender_role: string }>;
      orderFiles: unknown[];
      orderRatings: unknown[];
    };

    expect(response.status).toBe(200);
    expect(payload.orderHistory).toHaveLength(1);
    expect(payload.orderMessages).toHaveLength(1);
    expect(payload.orderMessages[0]?.sender_role).toBe("CUSTOMER");
    expect(payload.orderFiles).toHaveLength(1);
    expect(payload.orderRatings).toHaveLength(1);
    expect(mocks.from).toHaveBeenNthCalledWith(1, "orders");
    expect(mocks.from).toHaveBeenCalledWith("order_status_history");
  });

  it("does not fetch detail records for an order the customer does not own", async () => {
    mocks.from.mockImplementationOnce(() => {
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
      };
      return builder;
    });

    const response = await GET(
      makeRequest(
        `https://studio.example/api/portals/customer/workspace?orderId=${orderId}`
      )
    );
    const payload = (await response.json()) as { error: string };

    expect(response.status).toBe(404);
    expect(payload.error).toBe("Order not found.");
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed order IDs before querying Supabase", async () => {
    const response = await GET(
      makeRequest(
        "https://studio.example/api/portals/customer/workspace?orderId=not-a-uuid"
      )
    );

    expect(response.status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
