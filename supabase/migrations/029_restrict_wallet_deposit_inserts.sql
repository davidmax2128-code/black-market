-- Deposit creation is handled by the validated server route using service_role.
REVOKE INSERT ON TABLE public.wallet_transactions
  FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS wallet_deposit_own
  ON public.wallet_transactions;
