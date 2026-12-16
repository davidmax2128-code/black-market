ALTER TABLE public.customer_profiles
  ADD COLUMN IF NOT EXISTS phone_deprecated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS public.customer_contact_details (
  customer_id UUID PRIMARY KEY REFERENCES public.customer_profiles(user_id) ON DELETE CASCADE,
  phone_number TEXT,
  phone_verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT customer_contact_phone_e164 CHECK (
    phone_number IS NULL OR phone_number ~ '^\+[1-9][0-9]{7,14}$'
  ),
  CONSTRAINT customer_contact_verification_pair CHECK (
    (phone_number IS NULL) = (phone_verified_at IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.customer_phone_pending (
  customer_id UUID PRIMARY KEY REFERENCES public.customer_profiles(user_id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.customer_phone_pending(customer_id, phone_number)
SELECT user_id, phone
FROM public.customer_profiles
WHERE NULLIF(BTRIM(phone), '') IS NOT NULL
ON CONFLICT (customer_id) DO NOTHING;

UPDATE public.customer_profiles
SET phone = NULL,
    phone_deprecated_at = NOW()
WHERE phone IS NOT NULL;

INSERT INTO public.customer_contact_details(customer_id)
SELECT user_id
FROM public.customer_profiles
ON CONFLICT (customer_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.customer_phone_verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customer_profiles(user_id) ON DELETE CASCADE,
  phone_number TEXT NOT NULL CHECK (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
  status TEXT NOT NULL CHECK (status IN (
    'PENDING', 'PROVIDER_UNCONFIGURED', 'VERIFIED', 'EXPIRED', 'FAILED', 'SUPERSEDED'
  )),
  provider TEXT CHECK (provider IS NULL OR provider = 'TWILIO_VERIFY'),
  provider_reference TEXT,
  send_count INTEGER NOT NULL DEFAULT 0 CHECK (send_count >= 0),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  last_sent_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS customer_phone_verification_one_active
  ON public.customer_phone_verification_requests(customer_id)
  WHERE status IN ('PENDING', 'PROVIDER_UNCONFIGURED');
CREATE INDEX IF NOT EXISTS customer_phone_verification_customer_history
  ON public.customer_phone_verification_requests(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS customer_phone_verification_phone_history
  ON public.customer_phone_verification_requests(phone_number, created_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_phone_verification_send_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customer_profiles(user_id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.customer_phone_verification_requests(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_phone_send_events_customer_time
  ON public.customer_phone_verification_send_events(customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_contact_change_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customer_profiles(user_id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  old_phone_number TEXT,
  new_phone_number TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_contact_history_customer_time
  ON public.customer_contact_change_history(customer_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_contact_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customer_profiles(user_id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_role TEXT NOT NULL CHECK (actor_role IN ('SUPER_ADMIN', 'FINANCE', 'WORKER')),
  access_context TEXT NOT NULL CHECK (access_context IN ('ADMIN_DIRECTORY', 'FINANCE_DIRECTORY', 'ASSIGNED_PROJECT')),
  project_id UUID REFERENCES public.worker_projects(id) ON DELETE SET NULL,
  accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_contact_access_customer_time
  ON public.customer_contact_access_logs(customer_id, accessed_at DESC);

ALTER TABLE public.customer_contact_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_phone_pending ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_phone_verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_phone_verification_send_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_contact_change_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_contact_access_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY customer_contact_details_select ON public.customer_contact_details
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR (
      public.has_permission('finance:reports')
      AND phone_verified_at IS NOT NULL
    )
    OR public.is_super_admin_aal2()
  );

CREATE POLICY customer_phone_pending_select ON public.customer_phone_pending
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_super_admin_aal2());

CREATE POLICY customer_phone_verification_select ON public.customer_phone_verification_requests
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_super_admin_aal2());

CREATE POLICY customer_contact_history_select ON public.customer_contact_change_history
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_super_admin_aal2());

CREATE POLICY customer_contact_access_logs_select ON public.customer_contact_access_logs
  FOR SELECT TO authenticated
  USING (public.is_super_admin_aal2());

DROP POLICY IF EXISTS orders_select ON public.orders;
CREATE POLICY orders_select ON public.orders
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.has_permission('finance:view_transactions')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS customer_profiles_select ON public.customer_profiles;
CREATE POLICY customer_profiles_select ON public.customer_profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2());

REVOKE ALL ON public.customer_contact_details,
  public.customer_phone_pending,
  public.customer_phone_verification_requests,
  public.customer_phone_verification_send_events,
  public.customer_contact_change_history,
  public.customer_contact_access_logs
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.customer_contact_details,
  public.customer_phone_pending,
  public.customer_phone_verification_requests,
  public.customer_contact_change_history,
  public.customer_contact_access_logs
  TO authenticated;

GRANT ALL ON public.customer_contact_details,
  public.customer_phone_pending,
  public.customer_phone_verification_requests,
  public.customer_phone_verification_send_events,
  public.customer_contact_change_history,
  public.customer_contact_access_logs
  TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_customer_phone_verification(
  p_customer_id UUID,
  p_phone_number TEXT,
  p_provider_configured BOOLEAN
)
RETURNS TABLE (request_id UUID, request_status TEXT, request_send_count INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_contact public.customer_contact_details%ROWTYPE;
  v_request public.customer_phone_verification_requests%ROWTYPE;
  v_recent_sends INTEGER;
  v_phone_recent_sends INTEGER;
BEGIN
  IF p_phone_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'A valid E.164 phone number is required.';
  END IF;
  IF public.get_user_role(p_customer_id) <> 'CUSTOMER'
     OR NOT public.is_account_active(p_customer_id) THEN
    RAISE EXCEPTION 'An active customer account is required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.customer_profiles WHERE user_id = p_customer_id
  ) THEN
    RAISE EXCEPTION 'A customer profile is required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_phone_number));

  INSERT INTO public.customer_contact_details(customer_id)
  VALUES (p_customer_id)
  ON CONFLICT (customer_id) DO NOTHING;

  SELECT * INTO v_contact
  FROM public.customer_contact_details
  WHERE customer_id = p_customer_id
  FOR UPDATE;

  IF v_contact.phone_number = p_phone_number
     AND v_contact.phone_verified_at IS NOT NULL THEN
    RETURN QUERY SELECT NULL::UUID, 'VERIFIED'::TEXT, 0;
    RETURN;
  END IF;

  INSERT INTO public.customer_phone_pending(customer_id, phone_number, submitted_at)
  VALUES (p_customer_id, p_phone_number, NOW())
  ON CONFLICT (customer_id) DO UPDATE
    SET phone_number = EXCLUDED.phone_number,
        submitted_at = NOW();

  SELECT * INTO v_request
  FROM public.customer_phone_verification_requests
  WHERE customer_id = p_customer_id
    AND status IN ('PENDING', 'PROVIDER_UNCONFIGURED')
  FOR UPDATE;

  IF FOUND AND v_request.phone_number <> p_phone_number THEN
    UPDATE public.customer_phone_verification_requests
    SET status = 'SUPERSEDED', updated_at = NOW()
    WHERE id = v_request.id;
    v_request := NULL;
  END IF;

  IF v_request.id IS NOT NULL THEN
    IF NOT p_provider_configured THEN
      RETURN QUERY SELECT v_request.id, v_request.status, v_request.send_count;
      RETURN;
    END IF;

    IF v_request.last_sent_at IS NOT NULL
       AND v_request.last_sent_at > NOW() - INTERVAL '60 seconds' THEN
      RAISE EXCEPTION 'Please wait before requesting another verification message.';
    END IF;

    SELECT COUNT(*)::INTEGER INTO v_recent_sends
    FROM public.customer_phone_verification_send_events
    WHERE customer_id = p_customer_id
      AND created_at > NOW() - INTERVAL '24 hours';
    SELECT COUNT(*)::INTEGER INTO v_phone_recent_sends
    FROM public.customer_phone_verification_send_events event
    JOIN public.customer_phone_verification_requests request
      ON request.id = event.request_id
    WHERE request.phone_number = p_phone_number
      AND event.created_at > NOW() - INTERVAL '24 hours';
    IF v_recent_sends >= 5 OR v_phone_recent_sends >= 5 THEN
      RAISE EXCEPTION 'The daily verification message limit has been reached.';
    END IF;

    UPDATE public.customer_phone_verification_requests
    SET status = 'PENDING',
        provider = 'TWILIO_VERIFY',
        send_count = send_count + 1,
        attempt_count = 0,
        last_sent_at = NOW(),
        expires_at = NOW() + INTERVAL '10 minutes',
        updated_at = NOW()
    WHERE id = v_request.id
    RETURNING * INTO v_request;

    INSERT INTO public.customer_phone_verification_send_events(customer_id, request_id)
    VALUES (p_customer_id, v_request.id);
    RETURN QUERY SELECT v_request.id, v_request.status, v_request.send_count;
    RETURN;
  END IF;

  IF p_provider_configured THEN
    SELECT COUNT(*)::INTEGER INTO v_recent_sends
    FROM public.customer_phone_verification_send_events
    WHERE customer_id = p_customer_id
      AND created_at > NOW() - INTERVAL '24 hours';
    SELECT COUNT(*)::INTEGER INTO v_phone_recent_sends
    FROM public.customer_phone_verification_send_events event
    JOIN public.customer_phone_verification_requests request
      ON request.id = event.request_id
    WHERE request.phone_number = p_phone_number
      AND event.created_at > NOW() - INTERVAL '24 hours';
    IF v_recent_sends >= 5 OR v_phone_recent_sends >= 5 THEN
      RAISE EXCEPTION 'The daily verification message limit has been reached.';
    END IF;
  END IF;

  INSERT INTO public.customer_phone_verification_requests(
    customer_id, phone_number, status, provider, send_count, last_sent_at, expires_at
  )
  VALUES (
    p_customer_id,
    p_phone_number,
    CASE WHEN p_provider_configured THEN 'PENDING' ELSE 'PROVIDER_UNCONFIGURED' END,
    CASE WHEN p_provider_configured THEN 'TWILIO_VERIFY' ELSE NULL END,
    CASE WHEN p_provider_configured THEN 1 ELSE 0 END,
    CASE WHEN p_provider_configured THEN NOW() ELSE NULL END,
    CASE WHEN p_provider_configured THEN NOW() + INTERVAL '10 minutes' ELSE NULL END
  )
  RETURNING * INTO v_request;

  IF p_provider_configured THEN
    INSERT INTO public.customer_phone_verification_send_events(customer_id, request_id)
    VALUES (p_customer_id, v_request.id);
  END IF;

  RETURN QUERY SELECT v_request.id, v_request.status, v_request.send_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_customer_phone_verification_attempt(
  p_customer_id UUID
)
RETURNS TABLE (
  request_id UUID,
  phone_number TEXT,
  expires_at TIMESTAMPTZ,
  attempt_count INTEGER,
  request_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.customer_phone_verification_requests%ROWTYPE;
BEGIN
  IF public.get_user_role(p_customer_id) <> 'CUSTOMER'
     OR NOT public.is_account_active(p_customer_id) THEN
    RAISE EXCEPTION 'An active customer account is required.';
  END IF;

  SELECT * INTO v_request
  FROM public.customer_phone_verification_requests
  WHERE customer_id = p_customer_id
    AND status = 'PENDING'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no active phone verification request.';
  END IF;
  IF v_request.expires_at IS NULL OR v_request.expires_at <= NOW() THEN
    UPDATE public.customer_phone_verification_requests
    SET status = 'EXPIRED', updated_at = NOW()
    WHERE id = v_request.id;
    RETURN QUERY SELECT
      v_request.id, v_request.phone_number, v_request.expires_at,
      v_request.attempt_count, 'EXPIRED'::TEXT;
    RETURN;
  END IF;
  IF v_request.attempt_count >= 5 THEN
    UPDATE public.customer_phone_verification_requests
    SET status = 'FAILED', updated_at = NOW()
    WHERE id = v_request.id;
    RETURN QUERY SELECT
      v_request.id, v_request.phone_number, v_request.expires_at,
      v_request.attempt_count, 'FAILED'::TEXT;
    RETURN;
  END IF;

  UPDATE public.customer_phone_verification_requests
  SET attempt_count = attempt_count + 1,
      updated_at = NOW()
  WHERE id = v_request.id
  RETURNING * INTO v_request;

  RETURN QUERY SELECT
    v_request.id, v_request.phone_number, v_request.expires_at,
    v_request.attempt_count, v_request.status;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_customer_phone_verification(
  p_customer_id UUID,
  p_request_id UUID
)
RETURNS TABLE (phone_number TEXT, phone_verified_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.customer_phone_verification_requests%ROWTYPE;
  v_contact public.customer_contact_details%ROWTYPE;
  v_verified_at TIMESTAMPTZ := NOW();
BEGIN
  IF public.get_user_role(p_customer_id) <> 'CUSTOMER'
     OR NOT public.is_account_active(p_customer_id) THEN
    RAISE EXCEPTION 'An active customer account is required.';
  END IF;

  SELECT * INTO v_request
  FROM public.customer_phone_verification_requests
  WHERE id = p_request_id
    AND customer_id = p_customer_id
    AND status = 'PENDING'
    AND expires_at > NOW()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The phone verification request is no longer active.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.customer_phone_pending
    WHERE customer_id = p_customer_id
      AND phone_number = v_request.phone_number
  ) THEN
    RAISE EXCEPTION 'The pending phone number does not match the verification request.';
  END IF;

  INSERT INTO public.customer_contact_details(customer_id)
  VALUES (p_customer_id)
  ON CONFLICT (customer_id) DO NOTHING;
  SELECT * INTO v_contact
  FROM public.customer_contact_details
  WHERE customer_id = p_customer_id
  FOR UPDATE;

  UPDATE public.customer_contact_details
  SET phone_number = v_request.phone_number,
      phone_verified_at = v_verified_at,
      updated_at = v_verified_at
  WHERE customer_id = p_customer_id;

  DELETE FROM public.customer_phone_pending WHERE customer_id = p_customer_id;
  UPDATE public.customer_profiles SET phone = NULL WHERE user_id = p_customer_id;

  INSERT INTO public.customer_contact_change_history(
    customer_id, actor_id, old_phone_number, new_phone_number
  )
  VALUES (
    p_customer_id, p_customer_id, v_contact.phone_number, v_request.phone_number
  );

  UPDATE public.customer_phone_verification_requests
  SET status = 'VERIFIED', updated_at = v_verified_at
  WHERE id = v_request.id;

  RETURN QUERY SELECT v_request.phone_number, v_verified_at;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_customer_phone_verification(UUID, TEXT, BOOLEAN),
  public.reserve_customer_phone_verification_attempt(UUID),
  public.complete_customer_phone_verification(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_customer_phone_verification(UUID, TEXT, BOOLEAN),
  public.reserve_customer_phone_verification_attempt(UUID),
  public.complete_customer_phone_verification(UUID, UUID)
  TO service_role;

CREATE OR REPLACE FUNCTION public.require_verified_customer_phone_for_paid_orders()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status = 'PAID'
     AND COALESCE(auth.role(), '') <> 'service_role'
     AND (
       auth.uid() IS NULL
       OR auth.uid() <> NEW.customer_id
       OR NOT EXISTS (
         SELECT 1
         FROM public.customer_contact_details
         WHERE customer_id = NEW.customer_id
           AND phone_number IS NOT NULL
           AND phone_verified_at IS NOT NULL
       )
     ) THEN
    RAISE EXCEPTION 'A verified customer phone number is required before a paid order can be created.';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.require_verified_customer_phone_for_paid_orders()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS orders_require_verified_customer_phone ON public.orders;
CREATE TRIGGER orders_require_verified_customer_phone
  BEFORE INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.require_verified_customer_phone_for_paid_orders();
