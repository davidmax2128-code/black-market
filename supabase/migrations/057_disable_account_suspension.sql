UPDATE public.profiles
SET account_status = 'ACTIVE',
    updated_at = NOW()
WHERE account_status = 'SUSPENDED';

DROP TRIGGER IF EXISTS prevent_customer_worker_suspension ON public.profiles;

CREATE OR REPLACE FUNCTION public.prevent_account_suspension()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.account_status = 'SUSPENDED' THEN
    RAISE EXCEPTION 'Account suspension is disabled.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_account_suspension ON public.profiles;
CREATE TRIGGER prevent_account_suspension
BEFORE INSERT OR UPDATE OF account_status ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_account_suspension();
