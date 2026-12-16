CREATE INDEX IF NOT EXISTS idx_financial_transactions_type_status_amount
  ON public.financial_transactions (transaction_type, status)
  INCLUDE (amount_cents);

CREATE INDEX IF NOT EXISTS idx_financial_transactions_created_id
  ON public.financial_transactions (created_at DESC, id ASC);

CREATE INDEX IF NOT EXISTS idx_wallet_transactions_type_status_amount
  ON public.wallet_transactions (transaction_type, status)
  INCLUDE (amount_cents);

CREATE OR REPLACE FUNCTION public.get_finance_dashboard_summary()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH ledger_totals AS (
    SELECT
      COALESCE(SUM(amount_cents) FILTER (
        WHERE transaction_type = 'REVENUE' AND status = 'RECONCILED'
      ), 0)::bigint AS "reconciledRevenueCents",
      COALESCE(SUM(amount_cents) FILTER (
        WHERE transaction_type = 'REFUND' AND status = 'RECONCILED'
      ), 0)::bigint AS "reconciledRefundsCents",
      COALESCE(SUM(amount_cents) FILTER (
        WHERE transaction_type = 'EXPENSE' AND status = 'RECONCILED'
      ), 0)::bigint AS "reconciledExpensesCents",
      COALESCE(SUM(amount_cents) FILTER (
        WHERE transaction_type = 'PAYOUT' AND status = 'APPROVED'
      ), 0)::bigint AS "approvedPayoutsCents",
      COALESCE(SUM(amount_cents) FILTER (
        WHERE status = 'PENDING_APPROVAL'
      ), 0)::bigint AS "pendingApprovalCents"
    FROM public.financial_transactions
  ),
  wallet_totals AS (
    SELECT
      COALESCE(SUM(amount_cents), 0)::bigint AS "completedWalletPaymentsCents",
      COUNT(*)::bigint AS "completedWalletPaymentCount"
    FROM public.wallet_transactions
    WHERE transaction_type = 'ORDER_PAYMENT'
      AND status = 'COMPLETED'
  ),
  recent_transactions AS (
    SELECT
      id,
      transaction_type,
      reference_code,
      amount_cents,
      description,
      status,
      created_at
    FROM public.financial_transactions
    ORDER BY created_at DESC, id ASC
    LIMIT 20
  )
  SELECT jsonb_build_object(
    'reconciledRevenueCents', ledger_totals."reconciledRevenueCents",
    'reconciledRefundsCents', ledger_totals."reconciledRefundsCents",
    'reconciledExpensesCents', ledger_totals."reconciledExpensesCents",
    'approvedPayoutsCents', ledger_totals."approvedPayoutsCents",
    'pendingApprovalCents', ledger_totals."pendingApprovalCents",
    'completedWalletPaymentsCents', wallet_totals."completedWalletPaymentsCents",
    'completedWalletPaymentCount', wallet_totals."completedWalletPaymentCount",
    'recentTransactions', COALESCE(
      (SELECT jsonb_agg(to_jsonb(recent_transactions)) FROM recent_transactions),
      '[]'::jsonb
    )
  )
  FROM ledger_totals
  CROSS JOIN wallet_totals;
$$;

REVOKE ALL ON FUNCTION public.get_finance_dashboard_summary()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_finance_dashboard_summary()
  TO service_role;
