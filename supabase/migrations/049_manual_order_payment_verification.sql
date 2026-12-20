CREATE TABLE public.manual_order_payment_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  receipt_number TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  utr_reference TEXT NOT NULL,
  evidence_path TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT NOT NULL DEFAULT '',
  CHECK (
    (status = 'PENDING' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (status <> 'PENDING' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);

ALTER TABLE public.manual_order_payment_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.manual_order_payment_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.manual_order_payment_submissions TO service_role;

CREATE INDEX manual_order_payment_submissions_pending
  ON public.manual_order_payment_submissions(submitted_at)
  WHERE status = 'PENDING';
CREATE INDEX manual_order_payment_submissions_customer_order
  ON public.manual_order_payment_submissions(customer_id, order_id, submitted_at DESC);
CREATE UNIQUE INDEX manual_order_payment_submissions_utr_unique
  ON public.manual_order_payment_submissions(
    lower(regexp_replace(utr_reference, '[^A-Za-z0-9]', '', 'g'))
  );
CREATE UNIQUE INDEX manual_order_payment_submissions_one_pending_per_order
  ON public.manual_order_payment_submissions(order_id)
  WHERE status = 'PENDING';

CREATE OR REPLACE FUNCTION public.submit_manual_order_payment(
  p_order_id UUID,
  p_customer_id UUID,
  p_utr_reference TEXT,
  p_evidence_path TEXT
)
RETURNS TABLE (
  submission_id UUID,
  receipt_number TEXT,
  amount_cents INTEGER,
  submitted_at TIMESTAMPTZ,
  status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_submission_id UUID := gen_random_uuid();
  v_receipt_number TEXT;
  v_submitted_at TIMESTAMPTZ := clock_timestamp();
  v_reference TEXT := btrim(p_utr_reference);
BEGIN
  IF p_order_id IS NULL OR p_customer_id IS NULL
     OR v_reference IS NULL OR length(v_reference) < 6
     OR length(v_reference) > 100
     OR v_reference !~ '^[A-Za-z0-9][A-Za-z0-9 ._/-]*$' THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid payment submission details.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND customer_id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Order not found.';
  END IF;
  IF v_order.status <> 'PENDING' OR v_order.amount_cents <= 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Order is not awaiting direct payment.';
  END IF;

  v_receipt_number :=
    'NEX-PAY-' || upper(substr(replace(v_submission_id::text, '-', ''), 1, 12));

  INSERT INTO public.manual_order_payment_submissions (
    id, order_id, customer_id, receipt_number, amount_cents,
    utr_reference, evidence_path, submitted_at
  )
  VALUES (
    v_submission_id, p_order_id, p_customer_id, v_receipt_number,
    v_order.amount_cents, v_reference, p_evidence_path, v_submitted_at
  );

  INSERT INTO public.order_status_history (order_id, status, note)
  VALUES (
    p_order_id,
    v_order.status,
    'Direct UPI payment details submitted for Finance verification.'
  );

  INSERT INTO public.customer_notifications (user_id, title, message, kind)
  VALUES (
    p_customer_id,
    'Payment submitted for verification',
    'Your payment reference was submitted. Your order remains pending until Finance verifies the payment.',
    'PAYMENT'
  );

  RETURN QUERY
  SELECT v_submission_id, v_receipt_number, v_order.amount_cents,
         v_submitted_at, 'PENDING'::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.submit_manual_order_payment(UUID, UUID, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_manual_order_payment(UUID, UUID, TEXT, TEXT)
  TO service_role;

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

  SELECT *
  INTO v_submission
  FROM public.manual_order_payment_submissions
  WHERE id = p_submission_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'Payment submission not found.';
  END IF;
  IF v_submission.status <> 'PENDING' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Payment submission is no longer pending.';
  END IF;

  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = v_submission.order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.status <> 'PENDING'
     OR v_order.amount_cents <> v_submission.amount_cents THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Order no longer matches the submitted payment.';
  END IF;

  v_status := CASE p_decision WHEN 'APPROVE' THEN 'APPROVED' ELSE 'REJECTED' END;

  UPDATE public.manual_order_payment_submissions
  SET status = v_status,
      reviewed_by = p_actor_id,
      reviewed_at = clock_timestamp(),
      review_note = v_note
  WHERE id = p_submission_id
    AND status = 'PENDING';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'Payment submission is no longer pending.';
  END IF;

  IF p_decision = 'APPROVE' THEN
    UPDATE public.orders
    SET status = 'PAID', updated_at = clock_timestamp()
    WHERE id = v_order.id
      AND status = 'PENDING';

    UPDATE public.invoices
    SET status = 'PAID'
    WHERE order_id = v_order.id
      AND status = 'ISSUED';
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
