import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  requireApiAuth: vi.fn(),
  range: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.from }),
}));

import { GET } from "@/app/api/portals/customer/workspace/route";

describe("customer workspace pagination", () => {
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
        in: vi.fn(() => builder),
        order: vi.fn(() => builder),
        range: vi.fn((start: number, end: number) => {
          mocks.range(start, end);
          return builder;
        }),
        then: (
          resolve: (value: { data: unknown[]; count: number; error: null }) => unknown,
          reject: (reason: unknown) => unknown
        ) =>
          Promise.resolve({
            data:
              table === "orders"
                ? Array.from({ length: 26 }, (_, index) => ({
                    id: `order-${index + 1}`,
                    status: "PENDING",
                  }))
                : [],
            count: table === "orders" ? 53 : 0,
            error: null,
          }).then(resolve, reject),
      };
      return builder;
    });
  });

  it("returns a bounded page and accurate pagination metadata", async () => {
    const response = await GET(
      new Request(
        "https://studio.example/api/portals/customer/workspace?section=orders&page=2"
      )
    );
    const payload = (await response.json()) as {
      orders: Array<{ id: string }>;
      pagination: {
        orders: { page: number; hasMore: boolean; total: number };
      };
    };

    expect(response.status).toBe(200);
    expect(payload.orders).toHaveLength(25);
    expect(payload.orders[0]?.id).toBe("order-1");
    expect(payload.pagination.orders).toEqual({
      page: 2,
      hasMore: true,
      total: 53,
    });
    expect(mocks.range).toHaveBeenCalledWith(25, 50);
  });

  it("rejects an invalid page before querying Supabase", async () => {
    const response = await GET(
      new Request(
        "https://studio.example/api/portals/customer/workspace?section=orders&page=0"
      )
    );

    expect(response.status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
