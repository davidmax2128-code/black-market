BEGIN;

DELETE FROM public.role_permissions
WHERE role = 'ADMIN';

UPDATE public.staff_invitations
SET status = 'REVOKED',
    revoked_at = NOW()
WHERE assigned_role = 'ADMIN'
  AND status = 'PENDING';

DELETE FROM public.user_roles
WHERE role = 'ADMIN';

CREATE OR REPLACE FUNCTION public.reject_legacy_admin_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.role = 'ADMIN' THEN
    RAISE EXCEPTION 'The Admin role is retired. Assign access through the Super Admin portal.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reject_legacy_admin_role ON public.user_roles;
CREATE TRIGGER trg_reject_legacy_admin_role
  BEFORE INSERT OR UPDATE OF role ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.reject_legacy_admin_role();

CREATE OR REPLACE FUNCTION public.reject_legacy_admin_invitation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.assigned_role = 'ADMIN' AND NEW.status = 'PENDING' THEN
    RAISE EXCEPTION 'The Admin role is retired. Issue a Super Admin-managed invitation for a supported staff role.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reject_legacy_admin_invitation
  ON public.staff_invitations;
CREATE TRIGGER trg_reject_legacy_admin_invitation
  BEFORE INSERT OR UPDATE OF assigned_role, status ON public.staff_invitations
  FOR EACH ROW EXECUTE FUNCTION public.reject_legacy_admin_invitation();

COMMIT;
