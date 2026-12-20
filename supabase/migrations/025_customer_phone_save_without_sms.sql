ALTER TABLE public.customer_contact_details
  DROP CONSTRAINT IF EXISTS customer_contact_verification_pair;

INSERT INTO public.customer_contact_details AS contact (
  customer_id,
  phone_number,
  phone_verified_at,
  updated_at
)
SELECT customer_id, phone_number, NULL, submitted_at
FROM public.customer_phone_pending
WHERE phone_number ~ '^\+[1-9][0-9]{7,14}$'
ON CONFLICT (customer_id) DO UPDATE
SET phone_number = EXCLUDED.phone_number,
    phone_verified_at = NULL,
    updated_at = EXCLUDED.updated_at
WHERE contact.phone_number IS NULL;

UPDATE public.customer_phone_verification_requests
SET status = 'SUPERSEDED',
    updated_at = NOW()
WHERE status IN ('PENDING', 'PROVIDER_UNCONFIGURED');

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

DROP TRIGGER IF EXISTS orders_require_verified_customer_phone ON public.orders;
DROP FUNCTION IF EXISTS public.require_verified_customer_phone_for_paid_orders();

CREATE OR REPLACE FUNCTION public.require_customer_phone_for_paid_orders()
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
       )
     ) THEN
    RAISE EXCEPTION 'A saved customer phone number is required before a paid order can be created.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.require_customer_phone_for_paid_orders()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_require_customer_phone
  BEFORE INSERT OR UPDATE OF status ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.require_customer_phone_for_paid_orders();
