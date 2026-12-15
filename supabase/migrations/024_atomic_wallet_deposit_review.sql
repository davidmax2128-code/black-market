CREATE OR REPLACE FUNCTION public.review_wallet_deposit(
  p_transaction_id UUID,
  p_decision TEXT,
  p_actor_id UUID,
  p_request_id TEXT,
  p_ip_address TEXT,
  p_user_agent TEXT
)
RETURNS TABLE (
  transaction_id UUID,
  amount_cents INTEGER,
  status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_transaction public.wallet_transactions%ROWTYPE;
  v_new_status TEXT;
BEGIN
  IF p_decision IS NULL
     OR p_decision NOT IN ('APPROVE', 'REJECT')
     OR p_actor_id IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid wallet review arguments.';
  END IF;

  SELECT *
  INTO v_transaction
  FROM public.wallet_transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Wallet deposit not found.';
  END IF;

  IF v_transaction.transaction_type <> 'DEPOSIT'
     OR v_transaction.status <> 'PENDING' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Wallet deposit is not pending.';
  END IF;

  v_new_status := CASE p_decision
    WHEN 'APPROVE' THEN 'COMPLETED'
    ELSE 'REJECTED'
  END;

  IF p_decision = 'APPROVE' THEN
    INSERT INTO public.wallet_accounts (user_id, balance_cents)
    VALUES (v_transaction.user_id, v_transaction.amount_cents)
    ON CONFLICT (user_id) DO UPDATE
      SET balance_cents =
            wallet_accounts.balance_cents + EXCLUDED.balance_cents,
          updated_at = clock_timestamp();
  END IF;

  UPDATE public.wallet_transactions
  SET status = v_new_status,
      updated_at = clock_timestamp(),
      metadata = metadata || pg_catalog.jsonb_build_object(
        'finance_review',
        pg_catalog.jsonb_build_object(
          'decision', p_decision,
          'reviewed_by', p_actor_id,
          'reviewed_at', clock_timestamp()
        )
      )
  WHERE id = p_transaction_id
    AND transaction_type = 'DEPOSIT'
    AND status = 'PENDING'
  RETURNING status INTO v_new_status;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Wallet deposit is not pending.';
  END IF;

  INSERT INTO public.audit_logs (
    actor_id,
    action,
    target_account_id,
    target_resource,
    previous_value,
    new_value,
    ip_address,
    user_agent,
    request_id
  )
  VALUES (
    p_actor_id,
    CASE p_decision
      WHEN 'APPROVE' THEN 'FINANCE_WALLET_DEPOSIT_APPROVED'
      ELSE 'FINANCE_WALLET_DEPOSIT_REJECTED'
    END,
    v_transaction.user_id,
    'wallet_transactions:' || p_transaction_id::TEXT,
    pg_catalog.jsonb_build_object('status', 'PENDING'),
    pg_catalog.jsonb_build_object(
      'status', v_new_status,
      'amount_cents', v_transaction.amount_cents
    ),
    p_ip_address,
    p_user_agent,
    p_request_id
  );

  INSERT INTO public.customer_notifications (user_id, title, message, kind)
  VALUES (
    v_transaction.user_id,
    CASE p_decision
      WHEN 'APPROVE' THEN 'Wallet top-up approved'
      ELSE 'Wallet top-up rejected'
    END,
    CASE p_decision
      WHEN 'APPROVE' THEN 'Your wallet top-up has been approved and credited.'
      ELSE 'Your wallet top-up was not approved. Contact support if you need help.'
    END,
    'PAYMENT'
  );

  RETURN QUERY
  SELECT p_transaction_id, v_transaction.amount_cents, v_new_status;
END;
$$;

REVOKE ALL ON FUNCTION public.review_wallet_deposit(
  UUID, TEXT, UUID, TEXT, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_wallet_deposit(
  UUID, TEXT, UUID, TEXT, TEXT, TEXT
) TO service_role;
