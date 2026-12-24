CREATE OR REPLACE FUNCTION public.create_customer_order_direct_payment(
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
  v_delivery_preference TEXT;
  v_order_id UUID;
  v_invoice_number TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'An idempotency key is required.';
  END IF;

  v_delivery_preference := UPPER(
    BTRIM(COALESCE(v_service_details->>'deliveryPreference', 'STANDARD'))
  );
  IF v_delivery_preference NOT IN ('STANDARD', 'EXPRESS') THEN
    RAISE EXCEPTION 'Delivery preference must be Standard or Express.';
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
  v_amount := (v_product.price_cents * v_quantity) +
    CASE
      WHEN v_delivery_preference = 'EXPRESS' THEN 7000 * v_quantity
      ELSE 0
    END;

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
      'PENDING',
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
    CASE WHEN v_amount = 0 THEN 'PAID' ELSE 'ISSUED' END,
    v_service_details->>'courseCode',
    v_service_details->>'courseName',
    v_service_details->>'courseSlot',
    v_product.name,
    0,
    'DIRECT_UPI'
  );

  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (
    v_order_id,
    'PENDING',
    CASE WHEN v_amount = 0 THEN 'Free order created.' ELSE 'Direct UPI payment pending confirmation.' END
  );

  INSERT INTO public.customer_notifications (user_id, title, message, kind)
  VALUES (
    v_user_id,
    'Order created',
    CASE WHEN v_amount = 0 THEN 'Your free order has been created.' ELSE 'Complete the direct UPI payment. The order is pending confirmation.' END,
    'ORDER'
  );

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_customer_order_direct_payment(UUID, TEXT, JSONB, INTEGER, UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_customer_order_direct_payment(UUID, TEXT, JSONB, INTEGER, UUID)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_express_worker_project_priority()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_delivery_preference TEXT;
BEGIN
  IF NEW.order_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT UPPER(BTRIM(COALESCE(o.service_details->>'deliveryPreference', 'STANDARD')))
  INTO v_delivery_preference
  FROM public.orders AS o
  WHERE o.id = NEW.order_id;

  IF v_delivery_preference = 'EXPRESS' THEN
    NEW.priority := 'URGENT';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.enforce_express_worker_project_priority()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS enforce_express_worker_project_priority
  ON public.worker_projects;
CREATE TRIGGER enforce_express_worker_project_priority
  BEFORE INSERT OR UPDATE OF order_id, priority
  ON public.worker_projects
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_express_worker_project_priority();

UPDATE public.worker_projects AS project
SET priority = 'URGENT'
FROM public.orders AS orders
WHERE project.order_id = orders.id
  AND UPPER(BTRIM(COALESCE(orders.service_details->>'deliveryPreference', 'STANDARD'))) = 'EXPRESS'
  AND project.priority <> 'URGENT';
