export interface FinanceLedgerTransaction {
  id: string;
  transaction_type: "REVENUE" | "EXPENSE" | "REFUND" | "PAYOUT";
  reference_code: string;
  amount_cents: number;
  description: string;
  status: "RECORDED" | "PENDING_APPROVAL" | "APPROVED" | "RECONCILED" | "REJECTED";
  created_at: string;
}

export interface CompletedWalletPayment {
  amount_cents: number;
}

export function calculateFinanceDashboard(
  transactions: FinanceLedgerTransaction[],
  walletPayments: CompletedWalletPayment[]
) {
  const sum = (
    type: FinanceLedgerTransaction["transaction_type"],
    status: FinanceLedgerTransaction["status"]
  ) =>
    transactions
      .filter(
        (transaction) =>
          transaction.transaction_type === type && transaction.status === status
      )
      .reduce((total, transaction) => total + transaction.amount_cents, 0);

  return {
    reconciledRevenueCents: sum("REVENUE", "RECONCILED"),
    reconciledRefundsCents: sum("REFUND", "RECONCILED"),
    reconciledExpensesCents: sum("EXPENSE", "RECONCILED"),
    approvedPayoutsCents: sum("PAYOUT", "APPROVED"),
    pendingApprovalCents: transactions
      .filter((transaction) => transaction.status === "PENDING_APPROVAL")
      .reduce((total, transaction) => total + transaction.amount_cents, 0),
    completedWalletPaymentsCents: walletPayments.reduce(
      (total, payment) => total + payment.amount_cents,
      0
    ),
    completedWalletPaymentCount: walletPayments.length,
    recentTransactions: transactions.slice(0, 20),
  };
}
