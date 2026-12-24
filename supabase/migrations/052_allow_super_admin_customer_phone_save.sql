CREATE OR REPLACE FUNCTION public.save_customer_phone(
  p_customer_id UUID,
  p_phone_number TEXT
)
RETURNS TABLE (phone_number TEXT, phone_verified_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_contact public.customer_contact_details%ROWTYPE;
  v_saved_at TIMESTAMPTZ := NOW();
  v_role TEXT;
BEGIN
  IF p_phone_number !~ '^\+[1-9][0-9]{7,14}$' THEN
    RAISE EXCEPTION 'A valid E.164 phone number is required.';
  END IF;

  v_role := public.get_user_role(p_customer_id);
  IF v_role NOT IN ('CUSTOMER', 'SUPER_ADMIN')
     OR NOT public.is_account_active(p_customer_id) THEN
    RAISE EXCEPTION 'An active customer or Super Admin account is required.';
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

  UPDATE public.customer_contact_details
  SET phone_number = p_phone_number,
      phone_verified_at = CASE
        WHEN v_contact.phone_number = p_phone_number THEN v_contact.phone_verified_at
        ELSE NULL
      END,
      updated_at = v_saved_at
  WHERE customer_id = p_customer_id;

  IF v_contact.phone_number IS DISTINCT FROM p_phone_number THEN
    INSERT INTO public.customer_contact_change_history(
      customer_id, actor_id, old_phone_number, new_phone_number
    )
    VALUES (
      p_customer_id, p_customer_id, v_contact.phone_number, p_phone_number
    );
  END IF;

  UPDATE public.customer_phone_verification_requests
  SET status = 'SUPERSEDED',
      updated_at = v_saved_at
  WHERE customer_id = p_customer_id
    AND status IN ('PENDING', 'PROVIDER_UNCONFIGURED');

  RETURN QUERY
  SELECT contact.phone_number, contact.phone_verified_at
  FROM public.customer_contact_details AS contact
  WHERE contact.customer_id = p_customer_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_customer_phone(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_customer_phone(UUID, TEXT)
  TO service_role;
