BEGIN;

CREATE OR REPLACE FUNCTION public.remove_directory_account_access(
  p_actor_id UUID,
  p_target_user_id UUID,
  p_expected_role TEXT,
  p_ip_address TEXT DEFAULT NULL,
  p_user_agent TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account_status public.account_status;
  v_role public.app_role;
  v_archived_project_count INTEGER := 0;
BEGIN
  IF p_actor_id IS NULL
     OR NOT public.is_account_active(p_actor_id)
     OR public.get_user_role(p_actor_id) IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'An active Super Admin is required.';
  END IF;
  IF p_target_user_id IS NULL OR p_target_user_id = p_actor_id THEN
    RAISE EXCEPTION 'A different customer or worker account is required.';
  END IF;
  IF p_expected_role IS NULL OR p_expected_role NOT IN ('CUSTOMER', 'WORKER') THEN
    RAISE EXCEPTION 'Only customer and worker directory accounts can be removed.';
  END IF;

  SELECT profile.account_status, role_row.role
    INTO v_account_status, v_role
  FROM public.profiles AS profile
  JOIN public.user_roles AS role_row ON role_row.user_id = profile.id
  WHERE profile.id = p_target_user_id
  FOR UPDATE OF profile, role_row;

  IF NOT FOUND OR v_role::TEXT <> p_expected_role THEN
    RAISE EXCEPTION 'The account was not found in the requested directory.';
  END IF;

  IF v_role = 'WORKER' THEN
    UPDATE public.employee_profiles
    SET employment_status = 'TERMINATED',
        updated_at = NOW()
    WHERE user_id = p_target_user_id;
  ELSE
    UPDATE public.worker_projects
    SET archived_at = NOW(),
        archived_by = p_actor_id,
        updated_at = NOW()
    WHERE customer_id = p_target_user_id
      AND archived_at IS NULL;
    GET DIAGNOSTICS v_archived_project_count = ROW_COUNT;
  END IF;

  UPDATE public.profiles
  SET account_status = 'DEACTIVATED',
      updated_at = NOW()
  WHERE id = p_target_user_id;

  UPDATE public.active_sessions
  SET revoked_at = NOW(),
      revoked_by = p_actor_id,
      revoke_reason = 'SUPER_ADMIN_DIRECTORY_ACCOUNT_REMOVAL'
  WHERE user_id = p_target_user_id
    AND revoked_at IS NULL;

  DELETE FROM public.user_roles
  WHERE user_id = p_target_user_id
    AND role = v_role;

  INSERT INTO public.audit_logs(
    actor_id,
    action,
    target_account_id,
    target_resource,
    previous_value,
    new_value,
    ip_address,
    user_agent
  )
  VALUES (
    p_actor_id,
    CASE
      WHEN v_role = 'CUSTOMER' THEN 'CUSTOMER_DIRECTORY_ACCOUNT_REMOVED'
      ELSE 'WORKER_DIRECTORY_ACCOUNT_REMOVED'
    END,
    p_target_user_id,
    'profiles.account_status',
    jsonb_build_object(
      'role', v_role,
      'account_status', v_account_status
    ),
    jsonb_build_object(
      'role_removed', TRUE,
      'account_status', 'DEACTIVATED',
      'financial_and_work_history_retained', TRUE,
      'archived_project_count', v_archived_project_count
    ),
    p_ip_address,
    p_user_agent
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_directory_account_access(
  UUID, UUID, TEXT, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_directory_account_access(
  UUID, UUID, TEXT, TEXT, TEXT
) TO service_role;

COMMIT;
