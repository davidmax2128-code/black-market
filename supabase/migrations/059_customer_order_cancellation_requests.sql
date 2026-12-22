CREATE TABLE IF NOT EXISTS public.order_cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  review_note TEXT NOT NULL DEFAULT '',
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id)
);

ALTER TABLE public.order_cancellation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_cancellation_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.order_cancellation_requests TO service_role;

CREATE OR REPLACE FUNCTION public.request_order_cancellation(
  p_order_id UUID,
  p_customer_id UUID,
  p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request_id UUID;
  v_order_status TEXT;
BEGIN
  SELECT status INTO v_order_status
  FROM public.orders
  WHERE id = p_order_id AND customer_id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_order_status <> 'PENDING' THEN
    RAISE EXCEPTION 'Only pending orders can request cancellation.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_cancellation_requests
    WHERE order_id = p_order_id AND status = 'PENDING'
  ) THEN
    RAISE EXCEPTION 'A cancellation request is already pending.' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.order_cancellation_requests(order_id, customer_id, reason)
  VALUES (p_order_id, p_customer_id, left(btrim(COALESCE(p_reason, '')), 500))
  ON CONFLICT (order_id) DO UPDATE
  SET reason = EXCLUDED.reason,
      status = 'PENDING',
      reviewed_by = NULL,
      reviewed_at = NULL,
      review_note = '',
      requested_at = NOW()
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_order_cancellation(UUID, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_order_cancellation(UUID, UUID, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.review_order_cancellation(
  p_request_id UUID,
  p_decision TEXT,
  p_actor_id UUID,
  p_review_note TEXT
)
RETURNS TABLE(request_id UUID, order_id UUID, status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.order_cancellation_requests%ROWTYPE;
  v_status TEXT;
BEGIN
  IF p_decision NOT IN ('APPROVE', 'REJECT') THEN
    RAISE EXCEPTION 'Invalid cancellation decision.' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_request
  FROM public.order_cancellation_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Cancellation request is no longer pending.' USING ERRCODE = 'P0001';
  END IF;

  v_status := CASE WHEN p_decision = 'APPROVE' THEN 'APPROVED' ELSE 'REJECTED' END;

  UPDATE public.order_cancellation_requests
  SET status = v_status,
      reviewed_by = p_actor_id,
      reviewed_at = NOW(),
      review_note = left(btrim(COALESCE(p_review_note, '')), 500)
  WHERE id = p_request_id;

  IF p_decision = 'APPROVE' THEN
    UPDATE public.orders
    SET status = 'CANCELLED', updated_at = NOW()
    WHERE id = v_request.order_id AND status = 'PENDING';

    INSERT INTO public.order_status_history(order_id, status, note)
    VALUES (
      v_request.order_id,
      'CANCELLED',
      'Pending order cancellation approved by Finance.'
    );

    INSERT INTO public.customer_notifications(user_id, title, message, kind)
    VALUES (
      v_request.customer_id,
      'Order cancellation approved',
      'Finance approved cancellation of your pending order.',
      'ORDER'
    );
  ELSE
    INSERT INTO public.customer_notifications(user_id, title, message, kind)
    VALUES (
      v_request.customer_id,
      'Order cancellation request rejected',
      CASE WHEN btrim(COALESCE(p_review_note, '')) = ''
        THEN 'Finance rejected the cancellation request for your pending order.'
        ELSE 'Finance rejected the cancellation request: ' || left(btrim(p_review_note), 500)
      END,
      'ORDER'
    );
  END IF;

  RETURN QUERY
  SELECT p_request_id, v_request.order_id, v_status;
END;
$$;

REVOKE ALL ON FUNCTION public.review_order_cancellation(UUID, TEXT, UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_order_cancellation(UUID, TEXT, UUID, TEXT)
  TO service_role;
