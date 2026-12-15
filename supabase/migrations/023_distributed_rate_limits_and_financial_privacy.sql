CREATE UNIQUE INDEX IF NOT EXISTS wallet_transactions_utr_unique
  ON public.wallet_transactions (lower(btrim(utr)))
  WHERE utr IS NOT NULL AND btrim(utr) <> '';

CREATE TABLE IF NOT EXISTS public.api_rate_limit_events (
  key_hash TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS api_rate_limit_events_key_time
  ON public.api_rate_limit_events (key_hash, occurred_at);
CREATE INDEX IF NOT EXISTS api_rate_limit_events_expiry
  ON public.api_rate_limit_events (occurred_at);

REVOKE ALL ON TABLE public.api_rate_limit_events
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.api_rate_limit_events TO service_role;

CREATE OR REPLACE FUNCTION public.consume_api_rate_limit(
  p_key_hash TEXT,
  p_max_attempts INTEGER,
  p_window_ms INTEGER
)
RETURNS TABLE (
  allowed BOOLEAN,
  remaining INTEGER,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now TIMESTAMPTZ;
  v_window INTERVAL;
  v_attempt_count INTEGER;
  v_oldest_attempt TIMESTAMPTZ;
BEGIN
  IF p_key_hash IS NULL OR p_key_hash !~ '^[a-f0-9]{64}$'
     OR p_max_attempts < 1 OR p_window_ms < 1 THEN
    RAISE EXCEPTION 'Invalid rate-limit arguments.';
  END IF;

  v_window := make_interval(secs => p_window_ms / 1000.0);
  PERFORM pg_advisory_xact_lock(hashtextextended(p_key_hash, 0));
  v_now := clock_timestamp();

  WITH expired AS (
    SELECT ctid
    FROM public.api_rate_limit_events
    WHERE occurred_at < v_now - INTERVAL '24 hours'
    ORDER BY occurred_at
    LIMIT 100
  )
  DELETE FROM public.api_rate_limit_events AS events
  USING expired
  WHERE events.ctid = expired.ctid;

  DELETE FROM public.api_rate_limit_events
  WHERE key_hash = p_key_hash
    AND occurred_at <= v_now - v_window;

  SELECT count(*)::INTEGER, min(occurred_at)
  INTO v_attempt_count, v_oldest_attempt
  FROM public.api_rate_limit_events
  WHERE key_hash = p_key_hash;

  IF v_attempt_count >= p_max_attempts THEN
    RETURN QUERY
    SELECT FALSE, 0,
      GREATEST(
        1,
        CEIL(EXTRACT(EPOCH FROM (v_oldest_attempt + v_window - v_now)))::INTEGER
      );
    RETURN;
  END IF;

  INSERT INTO public.api_rate_limit_events (key_hash, occurred_at)
  VALUES (p_key_hash, v_now);

  RETURN QUERY
  SELECT TRUE, GREATEST(0, p_max_attempts - v_attempt_count - 1), 0;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_api_rate_limit(TEXT, INTEGER, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_api_rate_limit(TEXT, INTEGER, INTEGER)
  TO service_role;

REVOKE SELECT ON TABLE public.refund_requests FROM PUBLIC, anon, authenticated;
DROP VIEW IF EXISTS public.customer_refund_request_status;
CREATE VIEW public.customer_refund_request_status
  WITH (security_barrier = TRUE)
AS
SELECT
  id,
  user_id,
  amount_cents,
  status,
  created_at,
  updated_at
FROM public.refund_requests
WHERE user_id = (SELECT auth.uid());

GRANT SELECT ON public.customer_refund_request_status TO authenticated;
