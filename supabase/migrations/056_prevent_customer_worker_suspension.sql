UPDATE public.profiles AS profile
SET account_status = 'ACTIVE',
    updated_at = NOW()
FROM public.user_roles AS role_row
WHERE role_row.user_id = profile.id
  AND role_row.role::TEXT IN ('CUSTOMER', 'WORKER')
  AND profile.account_status = 'SUSPENDED';

CREATE OR REPLACE FUNCTION public.prevent_customer_worker_suspension()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_role TEXT;
BEGIN
  IF NEW.account_status = 'SUSPENDED' THEN
    SELECT role_row.role::TEXT
      INTO v_role
    FROM public.user_roles AS role_row
    WHERE role_row.user_id = NEW.id;

    IF v_role IN ('CUSTOMER', 'WORKER') THEN
      RAISE EXCEPTION 'Customer and Worker accounts cannot be suspended.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_customer_worker_suspension ON public.profiles;
CREATE TRIGGER prevent_customer_worker_suspension
BEFORE INSERT OR UPDATE OF account_status ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_customer_worker_suspension();
