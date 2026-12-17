import { describe, expect, it } from "vitest";
import {
  attachCustomerPaymentDisplay,
  type CustomerPaymentDisplay,
} from "@/lib/customer/payment-display";

describe("customer payment display", () => {
  it("adds only the customer-visible payment state and refund details", () => {
    const details = new Map<string, CustomerPaymentDisplay>([
      [
        "order-1",
        {
          status: "REFUNDED",
          refundAmountCents: 8500,
          refundedAt: "2026-12-17T12:00:00.000Z",
        },
      ],
    ]);

    expect(
      attachCustomerPaymentDisplay(
        [{ id: "invoice-1", order_id: "order-1", amount_cents: 12000 }],
        details,
        "order_id"
      )
    ).toEqual([
      {
        id: "invoice-1",
        order_id: "order-1",
        amount_cents: 12000,
        payment_status: "REFUNDED",
        refund_amount_cents: 8500,
        refunded_at: "2026-12-17T12:00:00.000Z",
      },
    ]);
  });
});
