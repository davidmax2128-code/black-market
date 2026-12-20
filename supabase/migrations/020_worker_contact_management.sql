CREATE TABLE IF NOT EXISTS public.employee_contact_details (
  worker_id UUID PRIMARY KEY REFERENCES public.employee_profiles(user_id) ON DELETE CASCADE,
  phone_number TEXT,
  phone_verified_at TIMESTAMPTZ,
  phone_submitted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT employee_contact_phone_e164 CHECK (
    phone_number IS NULL OR phone_number ~ '^\+[1-9][0-9]{7,14}$'
  ),
  CONSTRAINT employee_contact_verification_pair CHECK (
    (phone_number IS NULL) = (phone_verified_at IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.employee_phone_verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.employee_profiles(user_id) ON DELETE CASCADE,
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

CREATE UNIQUE INDEX IF NOT EXISTS employee_phone_verification_one_active
  ON public.employee_phone_verification_requests(worker_id)
  WHERE status IN ('PENDING', 'PROVIDER_UNCONFIGURED');
CREATE INDEX IF NOT EXISTS employee_phone_verification_worker_history
  ON public.employee_phone_verification_requests(worker_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.employee_phone_verification_send_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.employee_profiles(user_id) ON DELETE CASCADE,
  request_id UUID NOT NULL REFERENCES public.employee_phone_verification_requests(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS employee_phone_verification_send_events_worker_time
  ON public.employee_phone_verification_send_events(worker_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.employee_profile_change_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_id UUID NOT NULL REFERENCES public.employee_profiles(user_id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  field_name TEXT NOT NULL CHECK (field_name IN ('phone_number', 'full_name')),
  old_value TEXT,
  new_value TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS employee_profile_change_history_worker
  ON public.employee_profile_change_history(worker_id, created_at DESC);

ALTER TABLE public.employee_contact_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_phone_verification_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_phone_verification_send_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_profile_change_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY employee_contact_details_select ON public.employee_contact_details
  FOR SELECT TO authenticated
  USING (
    (auth.uid() = worker_id AND public.is_active_employee_staff())
    OR public.has_permission('finance:reports')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY employee_phone_verification_select ON public.employee_phone_verification_requests
  FOR SELECT TO authenticated
  USING (
    (auth.uid() = worker_id AND public.is_active_employee_staff())
    OR public.is_super_admin_aal2()
  );

CREATE POLICY employee_profile_change_history_select ON public.employee_profile_change_history
  FOR SELECT TO authenticated
  USING (
    (auth.uid() = worker_id AND public.is_active_employee_staff())
    OR public.is_super_admin_aal2()
  );

REVOKE ALL ON public.employee_contact_details,
  public.employee_phone_verification_requests,
  public.employee_phone_verification_send_events,
  public.employee_profile_change_history
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.employee_contact_details,
  public.employee_phone_verification_requests,
  public.employee_profile_change_history
  TO authenticated;
GRANT ALL ON public.employee_contact_details,
  public.employee_phone_verification_requests,
  public.employee_phone_verification_send_events,
  public.employee_profile_change_history
  TO service_role;

CREATE OR REPLACE FUNCTION public.reserve_worker_phone_verification(
  p_worker_id UUID,
  p_phone_number TEXT,
  p_provider_configured BOOLEAN
)
RETURNS TABLE (request_id UUID, request_status TEXT, request_send_count INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_employee public.employee_profiles%ROWTYPE;
  v_contact public.employee_contact_details%ROWTYPE;
  v_request public.employee_phone_verification_requests%ROWTYPE;
  v_recent_sends INTEGER;
BEGIN
  IF p_phone_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'A valid E.164 phone number is required.';
  END IF;
  IF public.get_user_role(p_worker_id) <> 'WORKER'
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active worker account is required.';
  END IF;

  SELECT * INTO v_employee
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employee.employment_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active worker profile is required.';
  END IF;

  SELECT * INTO v_contact
  FROM public.employee_contact_details
  WHERE worker_id = p_worker_id
  FOR UPDATE;
  IF FOUND AND v_contact.phone_number = p_phone_number
     AND v_contact.phone_verified_at IS NOT NULL THEN
    RETURN QUERY SELECT NULL::UUID, 'VERIFIED'::TEXT, 0;
    RETURN;
  END IF;

  INSERT INTO public.employee_contact_details(worker_id, phone_submitted_at)
  VALUES (p_worker_id, NOW())
  ON CONFLICT (worker_id) DO UPDATE
    SET phone_submitted_at = NOW(), updated_at = NOW();

  SELECT * INTO v_request
  FROM public.employee_phone_verification_requests
  WHERE worker_id = p_worker_id
    AND status IN ('PENDING', 'PROVIDER_UNCONFIGURED')
  FOR UPDATE;

  IF FOUND AND v_request.phone_number <> p_phone_number THEN
    UPDATE public.employee_phone_verification_requests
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
    FROM public.employee_phone_verification_send_events
    WHERE worker_id = p_worker_id
      AND created_at > NOW() - INTERVAL '24 hours';
    IF v_recent_sends >= 5 THEN
      RAISE EXCEPTION 'The daily verification message limit has been reached.';
    END IF;

    UPDATE public.employee_phone_verification_requests
    SET status = 'PENDING',
        provider = 'TWILIO_VERIFY',
        send_count = send_count + 1,
        attempt_count = 0,
        last_sent_at = NOW(),
        expires_at = NOW() + INTERVAL '10 minutes',
        updated_at = NOW()
    WHERE id = v_request.id
    RETURNING * INTO v_request;

    RETURN QUERY SELECT v_request.id, v_request.status, v_request.send_count;
    INSERT INTO public.employee_phone_verification_send_events(worker_id, request_id)
    VALUES (p_worker_id, v_request.id);
    RETURN;
  END IF;

  IF p_provider_configured THEN
    SELECT COUNT(*)::INTEGER INTO v_recent_sends
    FROM public.employee_phone_verification_send_events
    WHERE worker_id = p_worker_id
      AND created_at > NOW() - INTERVAL '24 hours';
    IF v_recent_sends >= 5 THEN
      RAISE EXCEPTION 'The daily verification message limit has been reached.';
    END IF;
  END IF;

  INSERT INTO public.employee_phone_verification_requests(
    worker_id, phone_number, status, provider, send_count, last_sent_at, expires_at
  )
  VALUES (
    p_worker_id,
    p_phone_number,
    CASE WHEN p_provider_configured THEN 'PENDING' ELSE 'PROVIDER_UNCONFIGURED' END,
    CASE WHEN p_provider_configured THEN 'TWILIO_VERIFY' ELSE NULL END,
    CASE WHEN p_provider_configured THEN 1 ELSE 0 END,
    CASE WHEN p_provider_configured THEN NOW() ELSE NULL END,
    CASE WHEN p_provider_configured THEN NOW() + INTERVAL '10 minutes' ELSE NULL END
  )
  RETURNING * INTO v_request;

  IF p_provider_configured THEN
    INSERT INTO public.employee_phone_verification_send_events(worker_id, request_id)
    VALUES (p_worker_id, v_request.id);
  END IF;

  RETURN QUERY SELECT v_request.id, v_request.status, v_request.send_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_worker_phone_verification_attempt(
  p_worker_id UUID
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
  v_employee_status TEXT;
  v_request public.employee_phone_verification_requests%ROWTYPE;
BEGIN
  IF public.get_user_role(p_worker_id) <> 'WORKER'
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active worker account is required.';
  END IF;
  SELECT employment_status INTO v_employee_status
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employee_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active worker profile is required.';
  END IF;

  SELECT * INTO v_request
  FROM public.employee_phone_verification_requests
  WHERE worker_id = p_worker_id
    AND status = 'PENDING'
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no active phone verification request.';
  END IF;
  IF v_request.expires_at IS NULL OR v_request.expires_at <= NOW() THEN
    UPDATE public.employee_phone_verification_requests
    SET status = 'EXPIRED', updated_at = NOW()
    WHERE id = v_request.id;
    RETURN QUERY SELECT
      v_request.id, v_request.phone_number, v_request.expires_at,
      v_request.attempt_count, 'EXPIRED'::TEXT;
    RETURN;
  END IF;
  IF v_request.attempt_count >= 5 THEN
    UPDATE public.employee_phone_verification_requests
    SET status = 'FAILED', updated_at = NOW()
    WHERE id = v_request.id;
    RETURN QUERY SELECT
      v_request.id, v_request.phone_number, v_request.expires_at,
      v_request.attempt_count, 'FAILED'::TEXT;
    RETURN;
  END IF;

  UPDATE public.employee_phone_verification_requests
  SET attempt_count = attempt_count + 1,
      updated_at = NOW()
  WHERE id = v_request.id
  RETURNING * INTO v_request;

  RETURN QUERY SELECT
    v_request.id, v_request.phone_number, v_request.expires_at,
    v_request.attempt_count, v_request.status;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_worker_phone_verification(
  p_worker_id UUID,
  p_request_id UUID
)
RETURNS TABLE (phone_number TEXT, phone_verified_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_employee_status TEXT;
  v_request public.employee_phone_verification_requests%ROWTYPE;
  v_contact public.employee_contact_details%ROWTYPE;
  v_verified_at TIMESTAMPTZ := NOW();
BEGIN
  IF public.get_user_role(p_worker_id) <> 'WORKER'
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active worker account is required.';
  END IF;
  SELECT employment_status INTO v_employee_status
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employee_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active worker profile is required.';
  END IF;

  SELECT * INTO v_request
  FROM public.employee_phone_verification_requests
  WHERE id = p_request_id
    AND worker_id = p_worker_id
    AND status = 'PENDING'
    AND expires_at > NOW()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The phone verification request is no longer active.';
  END IF;

  SELECT * INTO v_contact
  FROM public.employee_contact_details
  WHERE worker_id = p_worker_id
  FOR UPDATE;

  INSERT INTO public.employee_contact_details(
    worker_id, phone_number, phone_verified_at, phone_submitted_at, updated_at
  )
  VALUES (
    p_worker_id, v_request.phone_number, v_verified_at, NOW(), v_verified_at
  )
  ON CONFLICT (worker_id) DO UPDATE
    SET phone_number = EXCLUDED.phone_number,
        phone_verified_at = EXCLUDED.phone_verified_at,
        phone_submitted_at = COALESCE(
          public.employee_contact_details.phone_submitted_at, EXCLUDED.phone_submitted_at
        ),
        updated_at = EXCLUDED.updated_at;

  UPDATE public.employee_phone_verification_requests
  SET status = 'VERIFIED', updated_at = v_verified_at
  WHERE id = v_request.id;

  INSERT INTO public.employee_profile_change_history(
    worker_id, actor_id, field_name, old_value, new_value
  )
  VALUES (
    p_worker_id,
    p_worker_id,
    'phone_number',
    v_contact.phone_number,
    v_request.phone_number
  );

  RETURN QUERY SELECT v_request.phone_number, v_verified_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_worker_profile_name(
  p_worker_id UUID,
  p_full_name TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_previous_name TEXT;
  v_employee_status TEXT;
BEGIN
  IF public.get_user_role(p_worker_id) <> 'WORKER'
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active worker account is required.';
  END IF;
  SELECT employment_status INTO v_employee_status
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employee_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active worker profile is required.';
  END IF;
  IF length(trim(COALESCE(p_full_name, ''))) < 2
     OR length(trim(p_full_name)) > 100 THEN
    RAISE EXCEPTION 'Name must be between 2 and 100 characters.';
  END IF;

  SELECT full_name INTO v_previous_name
  FROM public.profiles
  WHERE id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Worker profile was not found.';
  END IF;

  UPDATE public.profiles
  SET full_name = trim(p_full_name)
  WHERE id = p_worker_id;

  IF v_previous_name IS DISTINCT FROM trim(p_full_name) THEN
    INSERT INTO public.employee_profile_change_history(
      worker_id, actor_id, field_name, old_value, new_value
    )
    VALUES (p_worker_id, p_worker_id, 'full_name', v_previous_name, trim(p_full_name));
  END IF;

  RETURN trim(p_full_name);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_worker_employee_details(
  p_actor_id UUID,
  p_worker_id UUID,
  p_department TEXT,
  p_job_title TEXT,
  p_employment_status TEXT,
  p_ip_address TEXT,
  p_user_agent TEXT
)
RETURNS TABLE (
  department TEXT,
  job_title TEXT,
  employment_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_previous public.employee_profiles%ROWTYPE;
  v_new_department TEXT;
  v_new_job_title TEXT;
  v_new_status TEXT;
BEGIN
  IF public.get_user_role(p_actor_id) <> 'SUPER_ADMIN'
     OR NOT public.is_account_active(p_actor_id) THEN
    RAISE EXCEPTION 'Active Super Admin access is required.';
  END IF;
  IF public.get_user_role(p_worker_id) <> 'WORKER' THEN
    RAISE EXCEPTION 'The selected account is not a worker.';
  END IF;
  IF (p_department IS NULL AND p_job_title IS NULL AND p_employment_status IS NULL)
     OR (p_department IS NOT NULL AND (
       length(trim(p_department)) < 1 OR length(trim(p_department)) > 80
     ))
     OR (p_job_title IS NOT NULL AND (
       length(trim(p_job_title)) < 1 OR length(trim(p_job_title)) > 80
     ))
     OR (p_employment_status IS NOT NULL AND p_employment_status NOT IN (
       'ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED'
     )) THEN
    RAISE EXCEPTION 'At least one valid employee field is required.';
  END IF;

  SELECT * INTO v_previous
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Worker profile was not found.';
  END IF;

  UPDATE public.employee_profiles
  SET department = COALESCE(trim(p_department), employee_profiles.department),
      job_title = COALESCE(trim(p_job_title), employee_profiles.job_title),
      employment_status = COALESCE(p_employment_status, employee_profiles.employment_status),
      updated_at = NOW()
  WHERE user_id = p_worker_id
  RETURNING employee_profiles.department,
            employee_profiles.job_title,
            employee_profiles.employment_status
       INTO v_new_department, v_new_job_title, v_new_status;

  INSERT INTO public.audit_logs(
    actor_id, action, target_account_id, target_resource,
    previous_value, new_value, ip_address, user_agent
  )
  VALUES (
    p_actor_id,
    'WORKER_PROFILE_UPDATED',
    p_worker_id,
    'employee_profiles',
    jsonb_build_object(
      'department', v_previous.department,
      'job_title', v_previous.job_title,
      'employment_status', v_previous.employment_status
    ),
    jsonb_build_object(
      'department', v_new_department,
      'job_title', v_new_job_title,
      'employment_status', v_new_status
    ),
    p_ip_address,
    p_user_agent
  );

  RETURN QUERY SELECT v_new_department, v_new_job_title, v_new_status;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_worker_phone_verification(UUID, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_worker_phone_verification(UUID, UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_worker_phone_verification_attempt(UUID)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_worker_profile_name(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.update_worker_employee_details(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_worker_phone_verification(UUID, TEXT, BOOLEAN)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_worker_phone_verification(UUID, UUID)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_worker_phone_verification_attempt(UUID)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.update_worker_profile_name(UUID, TEXT)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.update_worker_employee_details(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO service_role;
