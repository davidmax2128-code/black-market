BEGIN;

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
  v_role public.app_role;
BEGIN
  v_role := public.get_user_role(p_worker_id);
  IF v_role IS NULL
     OR v_role NOT IN ('WORKER', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active Worker or Super Admin account is required.';
  END IF;

  SELECT employment_status INTO v_employee_status
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employee_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active employee profile is required.';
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
    RAISE EXCEPTION 'Employee profile was not found.';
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
  v_role public.app_role;
BEGIN
  IF p_phone_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'A valid E.164 phone number is required.';
  END IF;

  v_role := public.get_user_role(p_worker_id);
  IF v_role IS NULL
     OR v_role NOT IN ('WORKER', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_worker_id) THEN
    RAISE EXCEPTION 'An active Worker or Super Admin account is required.';
  END IF;

  SELECT employment_status INTO v_employment_status
  FROM public.employee_profiles
  WHERE user_id = p_worker_id
  FOR UPDATE;
  IF NOT FOUND OR v_employment_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'An active employee profile is required.';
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

REVOKE ALL ON FUNCTION public.update_worker_profile_name(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_worker_profile_name(UUID, TEXT)
  TO service_role;

REVOKE ALL ON FUNCTION public.save_worker_phone(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_worker_phone(UUID, TEXT)
  TO service_role;

COMMIT;
