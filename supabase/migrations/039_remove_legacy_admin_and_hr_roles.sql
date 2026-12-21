BEGIN;

DELETE FROM public.role_permissions
WHERE role IN ('ADMIN', 'HR');

UPDATE public.staff_invitations
SET status = 'REVOKED',
    revoked_at = NOW()
WHERE assigned_role IN ('ADMIN', 'HR')
  AND status = 'PENDING';

DELETE FROM public.user_roles
WHERE role IN ('ADMIN', 'HR');

CREATE OR REPLACE FUNCTION public.reject_legacy_admin_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.role IN ('ADMIN', 'HR') THEN
    RAISE EXCEPTION 'The Admin and HR roles are retired. Assign FINANCE, WORKER, or SUPER_ADMIN access only.';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_legacy_admin_invitation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.assigned_role IN ('ADMIN', 'HR') AND NEW.status = 'PENDING' THEN
    RAISE EXCEPTION 'The Admin and HR roles are retired. Issue a supported staff-role invitation.';
  END IF;
  RETURN NEW;
END;
$$;

COMMIT;
