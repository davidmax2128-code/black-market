CREATE OR REPLACE FUNCTION public.schedule_exported_account_purge(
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
     OR public.get_user_role(p_actor_id) IS DISTINCT FROM 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'An active Super Admin is required.';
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

  PERFORM profile.id
  FROM public.profiles AS profile
  JOIN public.user_roles AS role_row ON role_row.user_id = profile.id
  WHERE profile.id = ANY(p_user_ids)
    AND role_row.role::TEXT = p_role
  FOR UPDATE OF profile, role_row;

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
      delete_after = GREATEST(
        existing.delete_after,
        EXCLUDED.delete_after
      ),
      created_by = EXCLUDED.created_by,
      last_error = NULL,
      updated_at = NOW();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_exported_account_purge(UUID, TEXT, UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_exported_account_purge(UUID, TEXT, UUID[])
  TO service_role;
