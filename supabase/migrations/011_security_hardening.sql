-- Security hardening:
-- 1) Discounts are server-controlled and clients cannot reduce order amounts.
-- 2) Customers cannot insert or update refund records directly; all refund writes
--    must use the server-side admin client and balance validation.

CREATE OR REPLACE FUNCTION public.create_customer_order_from_wallet(
  p_product_id UUID,
  p_service_type TEXT,
  p_service_details JSONB,
  p_discount_cents INTEGER DEFAULT 0
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_product public.products%ROWTYPE;
  v_quantity INTEGER;
  v_amount INTEGER;
  v_order_id UUID;
  v_invoice_number TEXT;
  v_balance_cents INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND is_published = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found.';
  END IF;

  v_quantity := GREATEST(
    LEAST(COALESCE((p_service_details->>'quantity')::INTEGER, 1), 20),
    1
  );

  -- p_discount_cents is intentionally ignored. Discounts require a separate
  -- server-controlled approval mechanism before they may be introduced.
  v_amount := v_product.price_cents * v_quantity;

  SELECT balance_cents
  INTO v_balance_cents
  FROM public.wallet_accounts
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF COALESCE(v_balance_cents, 0) < v_amount THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  INSERT INTO public.orders (
    customer_id,
    product_id,
    amount_cents,
    status,
    service_type,
    service_details,
    discount_cents
  )
  VALUES (
    v_user_id,
    p_product_id,
    v_amount,
    'PAID',
    p_service_type,
    COALESCE(p_service_details, '{}'::jsonb),
    0
  )
  RETURNING id INTO v_order_id;

  v_invoice_number :=
    'NEX-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' ||
    UPPER(SUBSTRING(v_order_id::text, 1, 8));

  INSERT INTO public.invoices (
    order_id,
    customer_id,
    invoice_number,
    amount_cents,
    status,
    course_code,
    course_name,
    course_slot,
    service_name,
    discount_cents,
    payment_source
  )
  VALUES (
    v_order_id,
    v_user_id,
    v_invoice_number,
    v_amount,
    'PAID',
    p_service_details->>'courseCode',
    p_service_details->>'courseName',
    p_service_details->>'courseSlot',
    v_product.name,
    0,
    'WALLET'
  );

  UPDATE public.wallet_accounts
  SET balance_cents = balance_cents - v_amount,
      updated_at = NOW()
  WHERE user_id = v_user_id;

  INSERT INTO public.wallet_transactions (
    user_id,
    transaction_type,
    status,
    amount_cents,
    reference,
    order_id,
    metadata
  )
  VALUES (
    v_user_id,
    'ORDER_PAYMENT',
    'COMPLETED',
    v_amount,
    v_invoice_number,
    v_order_id,
    jsonb_build_object(
      'service',
      v_product.name,
      'quantity',
      v_quantity
    )
  );

  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (v_order_id, 'PAID', 'Paid from customer wallet.');

  INSERT INTO public.customer_notifications (user_id, title, message, kind)
  VALUES (
    v_user_id,
    'Order created',
    'Your order has been created and is awaiting assignment.',
    'ORDER'
  );

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER)
  TO authenticated;

DROP POLICY IF EXISTS refund_requests_own ON public.refund_requests;
CREATE POLICY refund_requests_select_own ON public.refund_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

REVOKE INSERT, UPDATE ON TABLE public.refund_requests FROM authenticated;
GRANT SELECT ON TABLE public.refund_requests TO authenticated;

CREATE OR REPLACE FUNCTION public.request_wallet_refund(
  p_amount_cents INTEGER,
  p_bank_account_name TEXT,
  p_bank_account_number TEXT,
  p_bank_ifsc TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_balance_cents INTEGER;
  v_reserved_cents INTEGER;
  v_refund_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_amount_cents IS NULL OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be positive.';
  END IF;

  IF COALESCE(BTRIM(p_bank_account_name), '') = ''
    OR COALESCE(BTRIM(p_bank_account_number), '') = ''
    OR COALESCE(BTRIM(p_bank_ifsc), '') = '' THEN
    RAISE EXCEPTION 'Valid bank details are required.';
  END IF;

  SELECT balance_cents
  INTO v_balance_cents
  FROM public.wallet_accounts
  WHERE user_id = v_user_id
  FOR UPDATE;

  IF v_balance_cents IS NULL THEN
    RAISE EXCEPTION 'Wallet not found.';
  END IF;

  SELECT COALESCE(SUM(amount_cents), 0)
  INTO v_reserved_cents
  FROM public.refund_requests
  WHERE user_id = v_user_id
    AND status IN ('PENDING', 'APPROVED');

  IF v_reserved_cents + p_amount_cents > v_balance_cents THEN
    RAISE EXCEPTION 'Refund amount exceeds available wallet balance.';
  END IF;

  INSERT INTO public.refund_requests (
    user_id,
    amount_cents,
    bank_account_name,
    bank_account_number,
    bank_ifsc,
    status
  )
  VALUES (
    v_user_id,
    p_amount_cents,
    BTRIM(p_bank_account_name),
    BTRIM(p_bank_account_number),
    UPPER(BTRIM(p_bank_ifsc)),
    'PENDING'
  )
  RETURNING id INTO v_refund_id;

  RETURN v_refund_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_wallet_refund(INTEGER, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_wallet_refund(INTEGER, TEXT, TEXT, TEXT)
  TO authenticated;
