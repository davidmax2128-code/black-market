ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS idempotency_key UUID;

CREATE UNIQUE INDEX IF NOT EXISTS orders_customer_idempotency_key_unique
  ON public.orders (customer_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DROP FUNCTION IF EXISTS public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER);

CREATE FUNCTION public.create_customer_order_from_wallet(
  p_product_id UUID,
  p_service_type TEXT,
  p_service_details JSONB,
  p_discount_cents INTEGER,
  p_idempotency_key UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_product public.products%ROWTYPE;
  v_existing_order public.orders%ROWTYPE;
  v_service_details JSONB := COALESCE(p_service_details, '{}'::jsonb);
  v_quantity INTEGER;
  v_amount INTEGER;
  v_order_id UUID;
  v_invoice_number TEXT;
  v_balance_cents INTEGER;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required.';
  END IF;

  SELECT * INTO v_existing_order
  FROM public.orders
  WHERE customer_id = v_user_id
    AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.product_id IS DISTINCT FROM p_product_id
      OR v_existing_order.service_type IS DISTINCT FROM p_service_type
      OR v_existing_order.service_details IS DISTINCT FROM v_service_details THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different order request.';
    END IF;
    RETURN v_existing_order.id;
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = p_product_id AND is_published = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service not found.';
  END IF;

  IF p_service_type IS DISTINCT FROM v_product.slug THEN
    RAISE EXCEPTION 'Service type does not match product.';
  END IF;

  v_quantity := GREATEST(
    LEAST(COALESCE((v_service_details->>'quantity')::INTEGER, 1), 20),
    1
  );
  v_amount := v_product.price_cents * v_quantity;

  SELECT balance_cents
  INTO v_balance_cents
  FROM public.wallet_accounts
  WHERE user_id = v_user_id
  FOR UPDATE;

  SELECT * INTO v_existing_order
  FROM public.orders
  WHERE customer_id = v_user_id
    AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.product_id IS DISTINCT FROM p_product_id
      OR v_existing_order.service_type IS DISTINCT FROM p_service_type
      OR v_existing_order.service_details IS DISTINCT FROM v_service_details THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different order request.';
    END IF;
    RETURN v_existing_order.id;
  END IF;

  IF COALESCE(v_balance_cents, 0) < v_amount THEN
    RAISE EXCEPTION 'Insufficient wallet balance.';
  END IF;

  BEGIN
    INSERT INTO public.orders (
      customer_id,
      product_id,
      amount_cents,
      status,
      service_type,
      service_details,
      discount_cents,
      idempotency_key
    )
    VALUES (
      v_user_id,
      p_product_id,
      v_amount,
      'PAID',
      p_service_type,
      v_service_details,
      0,
      p_idempotency_key
    )
    RETURNING id INTO v_order_id;
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_existing_order
    FROM public.orders
    WHERE customer_id = v_user_id
      AND idempotency_key = p_idempotency_key;

    IF NOT FOUND THEN
      RAISE;
    END IF;

    IF v_existing_order.product_id IS DISTINCT FROM p_product_id
      OR v_existing_order.service_type IS DISTINCT FROM p_service_type
      OR v_existing_order.service_details IS DISTINCT FROM v_service_details THEN
      RAISE EXCEPTION 'Idempotency key was already used for a different order request.';
    END IF;
    RETURN v_existing_order.id;
  END;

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
    v_service_details->>'courseCode',
    v_service_details->>'courseName',
    v_service_details->>'courseSlot',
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

REVOKE ALL ON FUNCTION public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_order_from_wallet(UUID, TEXT, JSONB, INTEGER, UUID)
  TO authenticated;
