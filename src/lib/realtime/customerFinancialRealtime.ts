"use client";

import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type CustomerFinancialRealtimeHandlers = {
  onWalletBalanceChange: (balanceCents: number) => void;
  onOrderStatusChange: (orderId: string, status: string) => void;
};

type CustomerRealtimeConnector = {
  getAuthenticatedUserId: () => Promise<string | null>;
  subscribe: (userId: string) => () => void;
};

export function buildCustomerFinancialRealtimeFilters(userId: string) {
  return {
    walletBalance: {
      event: "UPDATE" as const,
      schema: "public",
      table: "wallet_accounts",
      filter: `user_id=eq.${userId}`,
    },
    orderStatus: {
      event: "UPDATE" as const,
      schema: "public",
      table: "orders",
      filter: `customer_id=eq.${userId}`,
    },
  };
}

export async function connectCustomerFinancialRealtime(
  customerId: string,
  connector: CustomerRealtimeConnector
): Promise<() => void> {
  const authenticatedUserId = await connector.getAuthenticatedUserId();
  if (!authenticatedUserId || authenticatedUserId !== customerId) {
    return () => {};
  }
  return connector.subscribe(authenticatedUserId);
}

export function useCustomerFinancialRealtime(
  customerId: string,
  handlers: CustomerFinancialRealtimeHandlers
) {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    let unsubscribe = () => {};

    void connectCustomerFinancialRealtime(customerId, {
      getAuthenticatedUserId: async () => {
        const { data, error } = await supabase.auth.getUser();
        if (error) throw error;
        return active ? data.user?.id ?? null : null;
      },
      subscribe: (userId) => {
        if (!active) return () => {};
        const filters = buildCustomerFinancialRealtimeFilters(userId);
        const channel = supabase
          .channel(`customer-financial:${userId}`)
          .on("postgres_changes", filters.walletBalance, (payload) => {
            const balanceCents = payload.new.balance_cents;
            if (
              typeof balanceCents === "number" &&
              Number.isSafeInteger(balanceCents) &&
              balanceCents >= 0
            ) {
              handlersRef.current.onWalletBalanceChange(balanceCents);
            }
          })
          .on("postgres_changes", filters.orderStatus, (payload) => {
            const orderId = payload.new.id;
            const status = payload.new.status;
            if (typeof orderId === "string" && typeof status === "string") {
              handlersRef.current.onOrderStatusChange(orderId, status);
            }
          })
          .subscribe((status) => {
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
              console.error(
                "Customer financial realtime subscription failed.",
                status
              );
            }
          });
        return () => {
          void supabase.removeChannel(channel);
        };
      },
    })
      .then((cleanup) => {
        if (active) unsubscribe = cleanup;
        else cleanup();
      })
      .catch((error: unknown) => {
        if (active) {
          console.error(
            "Could not authenticate customer financial realtime subscription.",
            error
          );
        }
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [customerId]);
}
