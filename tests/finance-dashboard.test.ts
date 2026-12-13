import { describe, expect, it } from "vitest";
import { calculateFinanceDashboard } from "@/lib/payments/finance-dashboard";

describe("Finance dashboard calculations", () => {
  it("counts only reconciled ledger amounts and keeps wallet payments separate", () => {
    const summary = calculateFinanceDashboard(
      [
        {
          id: "rev-1",
          transaction_type: "REVENUE",
          reference_code: "REV-1",
          amount_cents: 25000,
          description: "Captured sale",
          status: "RECONCILED",
          created_at: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "rev-2",
          transaction_type: "REVENUE",
          reference_code: "REV-2",
          amount_cents: 7000,
          description: "Not reconciled",
          status: "PENDING_APPROVAL",
          created_at: "2026-01-02T00:00:00.000Z",
        },
        {
          id: "ref-1",
          transaction_type: "REFUND",
          reference_code: "REF-1",
          amount_cents: 2000,
          description: "Refund",
          status: "RECONCILED",
          created_at: "2026-01-03T00:00:00.000Z",
        },
      ],
      [{ amount_cents: 5000 }, { amount_cents: 3000 }]
    );

    expect(summary).toMatchObject({
      reconciledRevenueCents: 25000,
      reconciledRefundsCents: 2000,
      pendingApprovalCents: 7000,
      completedWalletPaymentsCents: 8000,
      completedWalletPaymentCount: 2,
    });
  });
});
