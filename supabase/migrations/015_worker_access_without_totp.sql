-- Workers retain active-account checks but no longer require a TOTP/AAL2 session.
CREATE OR REPLACE FUNCTION public.is_worker_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_worker();
$$;

COMMENT ON FUNCTION public.is_worker_aal2() IS
  'Deprecated compatibility helper; Worker access now requires an active employee account, not AAL2.';

GRANT EXECUTE ON FUNCTION public.is_worker_aal2() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_active_employee_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND public.is_account_active(auth.uid())
    AND (
      (
        public.get_user_role(auth.uid()) = 'WORKER'
        AND public.is_active_worker()
      )
      OR (
        public.get_user_role(auth.uid()) IN ('ADMIN', 'FINANCE', 'HR')
        AND public.current_aal() = 'aal2'
        AND EXISTS (
          SELECT 1
          FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.require_mfa_reset = FALSE
        )
      )
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_active_employee_staff() TO authenticated;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role = ur.role
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND p.account_status = 'ACTIVE'
      AND rp.permission = p_permission
      AND (
        ur.role = 'CUSTOMER'
        OR (
          ur.role = 'WORKER'
          AND public.is_active_worker()
        )
        OR (
          ur.role IN ('ADMIN', 'FINANCE', 'HR', 'SUPER_ADMIN')
          AND public.current_aal() = 'aal2'
          AND p.require_mfa_reset = FALSE
        )
      )
  );
$$;
