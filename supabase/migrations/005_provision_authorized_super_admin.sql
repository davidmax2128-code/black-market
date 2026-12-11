-- Provision the sole authorized Super Admin identity after the Auth user exists.
-- This migration intentionally does not create or modify Supabase Auth users.
DO $$
DECLARE
  v_user_id UUID;
BEGIN
  SELECT id
  INTO v_user_id
  FROM auth.users
  WHERE LOWER(email) = 'pauldavidson2008year@gmail.com'
  LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHORIZED SUPER ADMIN NOT FOUND: sign in with pauldavidson2008year@gmail.com through Google OAuth before running this migration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE role = 'SUPER_ADMIN'
      AND user_id <> v_user_id
  ) THEN
    RAISE EXCEPTION 'SUPER ADMIN MIGRATION DENIED: another Super Admin already exists.';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, account_status)
  VALUES (
    v_user_id,
    'pauldavidson2008year@gmail.com',
    'Principal Super Administrator',
    'ACTIVE'
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = EXCLUDED.full_name,
    account_status = 'ACTIVE';

  INSERT INTO public.user_roles (user_id, role, assigned_by)
  VALUES (v_user_id, 'SUPER_ADMIN', v_user_id)
  ON CONFLICT (user_id) DO UPDATE SET
    role = 'SUPER_ADMIN',
    assigned_by = v_user_id;

  INSERT INTO public.employee_profiles (
    user_id,
    employee_code,
    department,
    job_title,
    invited_by
  )
  VALUES (
    v_user_id,
    'NEX-SA-001',
    'Executive Security',
    'Principal Super Administrator',
    v_user_id
  )
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.audit_logs (
    actor_id,
    action,
    target_account_id,
    target_resource,
    new_value
  )
  VALUES (
    v_user_id,
    'AUTHORIZED_SUPER_ADMIN_PROVISIONED',
    v_user_id,
    'user_roles',
    jsonb_build_object(
      'role',
      'SUPER_ADMIN',
      'email',
      'pauldavidson2008year@gmail.com'
    )
  );
END;
$$;
