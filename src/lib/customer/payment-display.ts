import type { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export type CustomerPaymentDisplay = {
  status: string;
  refundAmountCents: number | null;
  refundedAt: string | null;
};

export function attachCustomerPaymentDisplay(
  rows: Record<string, unknown>[],
  details: Map<string, CustomerPaymentDisplay>,
  orderIdField: "id" | "order_id" = "id"
) {
  return rows.map((row) => {
    const payment = details.get(String(row[orderIdField] ?? ""));
    const refunded = String(row.status ?? "").toUpperCase() === "REFUNDED";
    return {
      ...row,
      payment_status: payment?.status ?? null,
      refund_amount_cents:
        payment?.refundAmountCents ??
        (refunded ? Number(row.amount_cents ?? 0) : null),
      refunded_at:
        payment?.refundedAt ??
        (refunded && typeof row.updated_at === "string" ? row.updated_at : null),
    };
  });
}

export async function getCustomerPaymentDisplayByOrder(
  adminClient: AdminClient,
  customerId: string,
  orderIds: string[]
): Promise<{
  details: Map<string, CustomerPaymentDisplay>;
  error: Error | null;
}> {
  const details = new Map<string, CustomerPaymentDisplay>();
  const uniqueOrderIds = [...new Set(orderIds)];
  if (!uniqueOrderIds.length) return { details, error: null };

  const { data: payments, error: paymentError } = await adminClient
    .from("customer_payments")
    .select("id, order_id, status, amount_cents, updated_at")
    .eq("customer_id", customerId)
    .in("order_id", uniqueOrderIds)
    .order("updated_at", { ascending: false });
  if (paymentError) return { details, error: paymentError };

  const latestPaymentByOrder = new Map<
    string,
    {
      id: string;
      status: string;
      amount_cents: number;
      updated_at: string;
    }
  >();
  for (const payment of payments ?? []) {
    if (!latestPaymentByOrder.has(payment.order_id)) {
      latestPaymentByOrder.set(payment.order_id, payment);
    }
  }

  const refundedPayments = [...latestPaymentByOrder.values()].filter(
    (payment) => payment.status === "REFUNDED"
  );
  const refundTotals = new Map<string, { amount: number; latestAt: string }>();
  if (refundedPayments.length) {
    const { data: refunds, error: refundError } = await adminClient
      .from("refund_transactions")
      .select("payment_id, amount_cents, updated_at")
      .in(
        "payment_id",
        refundedPayments.map((payment) => payment.id)
      )
      .eq("status", "COMPLETED")
      .order("updated_at", { ascending: false });
    if (refundError) return { details, error: refundError };

    for (const refund of refunds ?? []) {
      const current = refundTotals.get(refund.payment_id);
      refundTotals.set(refund.payment_id, {
        amount: (current?.amount ?? 0) + Number(refund.amount_cents ?? 0),
        latestAt: current?.latestAt ?? refund.updated_at,
      });
    }
  }

  for (const [orderId, payment] of latestPaymentByOrder) {
    const refund = refundTotals.get(payment.id);
    details.set(orderId, {
      status: payment.status,
      refundAmountCents:
        payment.status === "REFUNDED"
          ? refund?.amount || Number(payment.amount_cents)
          : null,
      refundedAt:
        payment.status === "REFUNDED"
          ? refund?.latestAt ?? payment.updated_at
          : null,
    });
  }

  return { details, error: null };
}
