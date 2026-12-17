ALTER TABLE public.wallet_transactions
  DROP CONSTRAINT IF EXISTS wallet_transactions_amount_cents_check;

ALTER TABLE public.wallet_transactions
  ADD CONSTRAINT wallet_transactions_amount_cents_check
  CHECK (
    amount_cents > 0
    OR (amount_cents = 0 AND transaction_type = 'ORDER_PAYMENT')
  );
