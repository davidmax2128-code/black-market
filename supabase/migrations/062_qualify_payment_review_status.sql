CREATE OR REPLACE FUNCTION public.review_manual_order_payment(
  p_submission_id UUID,
  p_decision TEXT,
  p_actor_id UUID,
  p_review_note TEXT,
  p_request_id TEXT,
  p_ip_address TEXT,
  p_user_agent TEXT
)
RETURNS TABLE (
  submission_id UUID,
  order_id UUID,
  receipt_number TEXT,
  status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_submission public.manual_order_payment_submissions%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_status TEXT;
  v_note TEXT := left(btrim(COALESCE(p_review_note, '')), 500);
BEGIN
  IF p_submission_id IS NULL OR p_actor_id IS NULL
     OR p_decision NOT IN ('APPROVE', 'REJECT') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid payment review arguments.';
  END IF;

  SELECT submission.*
  INTO v_submission
  FROM public.manual_order_payment_submissions AS submission
  WHERE submission.id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Payment submission not found.';
  END IF;
  IF v_submission.status <> 'PENDING' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Payment submission is no longer pending.';
  END IF;

  SELECT target_order.*
  INTO v_order
  FROM public.orders AS target_order
  WHERE target_order.id = v_submission.order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.status <> 'PENDING'
     OR v_order.amount_cents <> v_submission.amount_cents THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Order no longer matches the submitted payment.';
  END IF;

  v_status := CASE p_decision WHEN 'APPROVE' THEN 'APPROVED' ELSE 'REJECTED' END;

  UPDATE public.manual_order_payment_submissions AS submission
  SET status = v_status,
      reviewed_by = p_actor_id,
      reviewed_at = clock_timestamp(),
      review_note = v_note
  WHERE submission.id = p_submission_id
    AND submission.status = 'PENDING';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Payment submission is no longer pending.';
  END IF;

  IF p_decision = 'APPROVE' THEN
    UPDATE public.orders AS target_order
    SET status = 'PAID', updated_at = clock_timestamp()
    WHERE target_order.id = v_order.id
      AND target_order.status = 'PENDING';

    UPDATE public.invoices AS invoice
    SET status = 'PAID'
    WHERE invoice.order_id = v_order.id
      AND invoice.status = 'ISSUED';
  END IF;

  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (
    v_order.id,
    CASE WHEN p_decision = 'APPROVE' THEN 'PAID' ELSE v_order.status END,
    CASE
      WHEN p_decision = 'APPROVE' THEN 'Direct UPI payment verified by Finance.'
      ELSE 'Direct UPI payment was not verified by Finance.'
    END || CASE WHEN v_note = '' THEN '' ELSE ' ' || v_note END
  );

  INSERT INTO public.customer_notifications (user_id, title, message, kind)
  VALUES (
    v_submission.customer_id,
    CASE WHEN p_decision = 'APPROVE' THEN 'Payment verified' ELSE 'Payment needs attention' END,
    CASE
      WHEN p_decision = 'APPROVE' THEN 'Finance verified your payment. Your order is now paid.'
      ELSE 'Finance could not verify your payment. Check your payment details and contact support if needed.'
    END,
    'PAYMENT'
  );

  INSERT INTO public.audit_logs (
    actor_id, action, target_account_id, target_resource,
    previous_value, new_value, ip_address, user_agent, request_id
  )
  VALUES (
    p_actor_id,
    CASE WHEN p_decision = 'APPROVE'
      THEN 'FINANCE_DIRECT_ORDER_PAYMENT_APPROVED'
      ELSE 'FINANCE_DIRECT_ORDER_PAYMENT_REJECTED'
    END,
    v_submission.customer_id,
    'manual_order_payment_submissions:' || p_submission_id::TEXT,
    pg_catalog.jsonb_build_object('status', 'PENDING'),
    pg_catalog.jsonb_build_object(
      'status', v_status,
      'order_id', v_order.id,
      'amount_cents', v_submission.amount_cents,
      'receipt_number', v_submission.receipt_number
    ),
    p_ip_address,
    p_user_agent,
    p_request_id
  );

  RETURN QUERY
  SELECT p_submission_id, v_order.id, v_submission.receipt_number, v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.review_manual_order_payment(UUID, TEXT, UUID, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_manual_order_payment(UUID, TEXT, UUID, TEXT, TEXT, TEXT, TEXT)
  TO service_role;
