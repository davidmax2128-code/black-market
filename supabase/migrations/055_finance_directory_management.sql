CREATE OR REPLACE FUNCTION public.remove_finance_directory_account_access(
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
     OR public.get_user_role(p_actor_id) NOT IN ('SUPER_ADMIN', 'FINANCE') THEN
    RAISE EXCEPTION 'An active Super Admin or Finance account is required.';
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
      revoke_reason = 'FINANCE_DIRECTORY_ACCOUNT_REMOVAL'
  WHERE user_id = p_target_user_id
    AND revoked_at IS NULL;

  DELETE FROM public.user_roles
  WHERE user_id = p_target_user_id
    AND role = v_role;

  INSERT INTO public.audit_logs(
    actor_id, action, target_account_id, target_resource,
    previous_value, new_value, ip_address, user_agent
  )
  VALUES (
    p_actor_id,
    CASE WHEN v_role = 'CUSTOMER'
      THEN 'FINANCE_CUSTOMER_DIRECTORY_ACCOUNT_REMOVED'
      ELSE 'FINANCE_WORKER_DIRECTORY_ACCOUNT_REMOVED'
    END,
    p_target_user_id,
    'profiles.account_status',
    jsonb_build_object('role', v_role, 'account_status', v_account_status),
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

REVOKE ALL ON FUNCTION public.remove_finance_directory_account_access(UUID, UUID, TEXT, TEXT, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_finance_directory_account_access(UUID, UUID, TEXT, TEXT, TEXT)
  TO service_role;

CREATE OR REPLACE FUNCTION public.schedule_finance_exported_account_purge(
  p_actor_id UUID,
  p_role TEXT,
  p_user_ids UUID[]
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count INTEGER;
  v_requested_count INTEGER;
BEGIN
  IF p_actor_id IS NULL
     OR NOT public.is_account_active(p_actor_id)
     OR public.get_user_role(p_actor_id) NOT IN ('SUPER_ADMIN', 'FINANCE') THEN
    RAISE EXCEPTION 'An active Super Admin or Finance account is required.';
  END IF;
  IF p_role NOT IN ('CUSTOMER', 'WORKER')
     OR p_user_ids IS NULL
     OR cardinality(p_user_ids) = 0
     OR array_position(p_user_ids, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'A directory role and at least one valid account are required.';
  END IF;

  SELECT COUNT(DISTINCT user_id)
    INTO v_requested_count
  FROM unnest(p_user_ids) AS requested(user_id);

  SELECT COUNT(DISTINCT role_row.user_id)
    INTO v_count
  FROM public.user_roles AS role_row
  JOIN public.profiles AS profile ON profile.id = role_row.user_id
  WHERE role_row.user_id = ANY(p_user_ids)
    AND role_row.role::TEXT = p_role;

  IF v_count <> v_requested_count THEN
    RAISE EXCEPTION 'One or more exported accounts are no longer in the requested directory.';
  END IF;

  INSERT INTO public.exported_account_purge_queue AS existing(
    user_id, role, delete_after, created_by, last_error, updated_at
  )
  SELECT DISTINCT
    role_row.user_id,
    p_role,
    NOW() + INTERVAL '72 hours',
    p_actor_id,
    NULL,
    NOW()
  FROM public.user_roles AS role_row
  WHERE role_row.user_id = ANY(p_user_ids)
    AND role_row.role::TEXT = p_role
  ON CONFLICT (user_id) DO UPDATE
  SET role = EXCLUDED.role,
      delete_after = GREATEST(existing.delete_after, EXCLUDED.delete_after),
      created_by = EXCLUDED.created_by,
      last_error = NULL,
      updated_at = NOW();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_finance_exported_account_purge(UUID, TEXT, UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_finance_exported_account_purge(UUID, TEXT, UUID[])
  TO service_role;
