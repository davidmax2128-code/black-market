ALTER TABLE public.employee_contact_details
  DROP CONSTRAINT IF EXISTS employee_contact_verification_pair;

WITH latest_requests AS (
  SELECT DISTINCT ON (worker_id)
    worker_id,
    phone_number,
    created_at,
    status
  FROM public.employee_phone_verification_requests
  ORDER BY worker_id, created_at DESC, id DESC
)
INSERT INTO public.employee_profile_change_history(
  worker_id, actor_id, field_name, old_value, new_value
)
SELECT
  contact.worker_id,
  contact.worker_id,
  'phone_number',
  contact.phone_number,
  request.phone_number
FROM public.employee_contact_details AS contact
JOIN latest_requests AS request
  ON request.worker_id = contact.worker_id
WHERE request.status IN ('PENDING', 'PROVIDER_UNCONFIGURED', 'FAILED', 'EXPIRED')
  AND contact.phone_number IS DISTINCT FROM request.phone_number;

WITH latest_requests AS (
  SELECT DISTINCT ON (worker_id)
    worker_id,
    phone_number,
    created_at,
    status
  FROM public.employee_phone_verification_requests
  ORDER BY worker_id, created_at DESC, id DESC
)
UPDATE public.employee_contact_details AS contact
SET phone_number = request.phone_number,
    phone_verified_at = NULL,
    phone_submitted_at = request.created_at,
    updated_at = NOW()
FROM latest_requests AS request
WHERE request.worker_id = contact.worker_id
  AND request.status IN ('PENDING', 'PROVIDER_UNCONFIGURED', 'FAILED', 'EXPIRED')
  AND contact.phone_number IS DISTINCT FROM request.phone_number;

UPDATE public.employee_phone_verification_requests
SET status = 'SUPERSEDED',
    updated_at = NOW()
WHERE status IN ('PENDING', 'PROVIDER_UNCONFIGURED');

CREATE OR REPLACE FUNCTION public.save_worker_phone(
  p_worker_id UUID,
  p_phone_number TEXT
)
RETURNS TABLE (
  phone_number TEXT,
  phone_verified_at TIMESTAMPTZ,
  phone_submitted_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_employment_status TEXT;
  v_contact public.employee_contact_details%ROWTYPE;
  v_saved_at TIMESTAMPTZ := NOW();
BEGIN
  IF p_phone_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'A valid E.164 phone number is required.';
  END IF;
  IF public.get_user_role(p_worker_id) <> 'WORKER'
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active worker account is required.';
  END IF;

  SELECT employment_status INTO v_employment_status
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employment_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active worker profile is required.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_phone_number));

  INSERT INTO public.employee_contact_details(worker_id)
  VALUES (p_worker_id)
  ON CONFLICT (worker_id) DO NOTHING;

  SELECT * INTO v_contact
  FROM public.employee_contact_details
  WHERE worker_id = p_worker_id
  FOR UPDATE;

  UPDATE public.employee_contact_details
  SET phone_number = p_phone_number,
      phone_verified_at = CASE
        WHEN v_contact.phone_number = p_phone_number THEN v_contact.phone_verified_at
        ELSE NULL
      END,
      phone_submitted_at = v_saved_at,
      updated_at = v_saved_at
  WHERE worker_id = p_worker_id;

  IF v_contact.phone_number IS DISTINCT FROM p_phone_number THEN
    INSERT INTO public.employee_profile_change_history(
      worker_id, actor_id, field_name, old_value, new_value
    )
    VALUES (
      p_worker_id, p_worker_id, 'phone_number',
      v_contact.phone_number, p_phone_number
    );
  END IF;

  UPDATE public.employee_phone_verification_requests
  SET status = 'SUPERSEDED',
      updated_at = v_saved_at
  WHERE worker_id = p_worker_id
    AND status IN ('PENDING', 'PROVIDER_UNCONFIGURED');

  RETURN QUERY
  SELECT contact.phone_number, contact.phone_verified_at, contact.phone_submitted_at
  FROM public.employee_contact_details AS contact
  WHERE contact.worker_id = p_worker_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_worker_phone(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_worker_phone(UUID, TEXT)
  TO service_role;

REVOKE ALL ON FUNCTION public.reserve_worker_phone_verification(UUID, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.complete_worker_phone_verification(UUID, UUID)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.reserve_worker_phone_verification_attempt(UUID)
  FROM PUBLIC, anon, authenticated, service_role;
