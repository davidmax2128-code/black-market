CREATE OR REPLACE FUNCTION public.review_order_cancellation(
  p_request_id UUID,
  p_decision TEXT,
  p_actor_id UUID,
  p_review_note TEXT
)
RETURNS TABLE(request_id UUID, order_id UUID, status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request public.order_cancellation_requests%ROWTYPE;
  v_status TEXT;
BEGIN
  IF p_decision NOT IN ('APPROVE', 'REJECT') THEN
    RAISE EXCEPTION 'Invalid cancellation decision.' USING ERRCODE = '22023';
  END IF;

  SELECT cancellation_request.*
  INTO v_request
  FROM public.order_cancellation_requests AS cancellation_request
  WHERE cancellation_request.id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF v_request.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Cancellation request is no longer pending.' USING ERRCODE = 'P0001';
  END IF;

  v_status := CASE WHEN p_decision = 'APPROVE' THEN 'APPROVED' ELSE 'REJECTED' END;

  UPDATE public.order_cancellation_requests AS cancellation_request
  SET status = v_status,
      reviewed_by = p_actor_id,
      reviewed_at = NOW(),
      review_note = left(btrim(COALESCE(p_review_note, '')), 500)
  WHERE cancellation_request.id = p_request_id
    AND cancellation_request.status = 'PENDING';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancellation request is no longer pending.' USING ERRCODE = 'P0001';
  END IF;

  IF p_decision = 'APPROVE' THEN
    UPDATE public.orders AS target_order
    SET status = 'CANCELLED', updated_at = NOW()
    WHERE target_order.id = v_request.order_id
      AND target_order.status = 'PENDING';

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
