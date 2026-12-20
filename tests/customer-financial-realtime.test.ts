import { describe, expect, it, vi } from "vitest";
import {
  buildCustomerFinancialRealtimeFilters,
  connectCustomerFinancialRealtime,
} from "@/lib/realtime/customerFinancialRealtime";

describe("customer financial realtime", () => {
  it("filters wallet and order changes to the authenticated customer", () => {
    expect(buildCustomerFinancialRealtimeFilters("customer-123")).toEqual({
      walletBalance: {
        event: "UPDATE",
        schema: "public",
        table: "wallet_accounts",
        filter: "user_id=eq.customer-123",
      },
      orderStatus: {
        event: "UPDATE",
        schema: "public",
        table: "orders",
        filter: "customer_id=eq.customer-123",
      },
    });
  });

  it("does not subscribe when the authenticated user differs from the requested customer", async () => {
    const subscribe = vi.fn(() => vi.fn());
    const cleanup = await connectCustomerFinancialRealtime("customer-a", {
      getAuthenticatedUserId: async () => "customer-b",
      subscribe,
    });

    cleanup();

    expect(subscribe).not.toHaveBeenCalled();
  });

  it("does not subscribe when authentication cannot be verified", async () => {
    const subscribe = vi.fn(() => vi.fn());
    await expect(
      connectCustomerFinancialRealtime("customer-a", {
        getAuthenticatedUserId: async () => {
          throw new Error("Auth lookup failed");
        },
        subscribe,
      })
    ).rejects.toThrow("Auth lookup failed");

    expect(subscribe).not.toHaveBeenCalled();
  });

  it("unsubscribes the customer-scoped channel when disconnected", async () => {
    const unsubscribe = vi.fn();
    const subscribe = vi.fn(() => unsubscribe);
    const cleanup = await connectCustomerFinancialRealtime("customer-a", {
      getAuthenticatedUserId: async () => "customer-a",
      subscribe,
    });

    expect(subscribe).toHaveBeenCalledWith("customer-a");
    cleanup();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});
