BEGIN;

CREATE TABLE public.exported_account_purge_queue (
  user_id UUID PRIMARY KEY,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER', 'WORKER')),
  delete_after TIMESTAMPTZ NOT NULL,
  storage_objects JSONB NOT NULL DEFAULT '[]'::JSONB,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX exported_account_purge_due
  ON public.exported_account_purge_queue(delete_after);

ALTER TABLE public.exported_account_purge_queue ENABLE ROW LEVEL SECURITY;

CREATE SCHEMA IF NOT EXISTS private;
GRANT USAGE ON SCHEMA private TO postgres;
CREATE TABLE private.exported_account_purge_guard (
  token TEXT PRIMARY KEY
);
INSERT INTO private.exported_account_purge_guard(token)
VALUES (encode(extensions.gen_random_bytes(32), 'hex'))
ON CONFLICT DO NOTHING;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE private.exported_account_purge_guard
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_purge_token TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT token INTO v_purge_token
    FROM private.exported_account_purge_guard
    LIMIT 1;
    IF current_setting('nexora.exported_account_purge', TRUE) = v_purge_token THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'NEXORA SECURITY VIOLATION: audit_logs records are strictly immutable and cannot be modified or deleted.';
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_financial_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_purge_token TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT token INTO v_purge_token
    FROM private.exported_account_purge_guard
    LIMIT 1;
    IF current_setting('nexora.exported_account_purge', TRUE) = v_purge_token THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'Financial ledger entries are immutable; record a correction instead.';
END;
$$;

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
    NOW() + INTERVAL '23 hours',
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

CREATE OR REPLACE FUNCTION public.purge_exported_account_data(
  p_user_id UUID,
  p_role TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.exported_account_purge_queue%ROWTYPE;
  v_account_role TEXT;
  v_parent RECORD;
  v_fk RECORD;
  v_relation RECORD;
  v_column RECORD;
  v_join_predicate TEXT;
  v_storage_objects JSONB;
  v_new_storage_objects JSONB;
  v_bucket TEXT;
  v_relation_name TEXT;
  v_nullable BOOLEAN;
  v_set_clause TEXT;
BEGIN
  SELECT *
    INTO v_job
  FROM public.exported_account_purge_queue
  WHERE user_id = p_user_id
    AND role = p_role
    AND delete_after <= NOW()
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('eligible', FALSE, 'storage_objects', '[]'::JSONB);
  END IF;
  IF p_role NOT IN ('CUSTOMER', 'WORKER') THEN
    RAISE EXCEPTION 'Only customer and worker account exports can be purged.';
  END IF;

  v_storage_objects := COALESCE(v_job.storage_objects, '[]'::JSONB);
  SELECT role_row.role::TEXT
    INTO v_account_role
  FROM public.user_roles AS role_row
  WHERE role_row.user_id = p_user_id;

  IF v_account_role IS NOT NULL AND v_account_role <> p_role THEN
    RAISE EXCEPTION 'The queued account role has changed; refusing to purge it.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    IF v_account_role IS NULL THEN
      RAISE EXCEPTION 'The queued account no longer has its expected directory role.';
    END IF;

    CREATE TEMP TABLE exported_account_purge_rows (
      relation_id OID NOT NULL,
      row_tid TID NOT NULL,
      depth INTEGER NOT NULL,
      expanded BOOLEAN NOT NULL DEFAULT FALSE,
      PRIMARY KEY (relation_id, row_tid)
    ) ON COMMIT DROP;

    INSERT INTO pg_temp.exported_account_purge_rows(relation_id, row_tid, depth)
    SELECT 'public.profiles'::REGCLASS::OID, ctid, 0
    FROM public.profiles
    WHERE id = p_user_id;

    LOOP
      SELECT relation_id, row_tid, depth
        INTO v_parent
      FROM pg_temp.exported_account_purge_rows
      WHERE NOT expanded
      ORDER BY depth
      LIMIT 1;

      EXIT WHEN NOT FOUND;

      UPDATE pg_temp.exported_account_purge_rows
      SET expanded = TRUE
      WHERE relation_id = v_parent.relation_id
        AND row_tid = v_parent.row_tid;

      FOR v_fk IN
        SELECT
          constraint_row.conrelid,
          constraint_row.confrelid,
          constraint_row.conkey,
          constraint_row.confkey,
          child_namespace.nspname AS child_schema,
          child_relation.relname AS child_name,
          parent_namespace.nspname AS parent_schema,
          parent_relation.relname AS parent_name
        FROM pg_constraint AS constraint_row
        JOIN pg_class AS child_relation
          ON child_relation.oid = constraint_row.conrelid
        JOIN pg_namespace AS child_namespace
          ON child_namespace.oid = child_relation.relnamespace
        JOIN pg_class AS parent_relation
          ON parent_relation.oid = constraint_row.confrelid
        JOIN pg_namespace AS parent_namespace
          ON parent_namespace.oid = parent_relation.relnamespace
        WHERE constraint_row.contype = 'f'
          AND constraint_row.confrelid = v_parent.relation_id
          AND child_namespace.nspname = 'public'
          AND child_relation.relkind = 'r'
      LOOP
        SELECT string_agg(
          format('child.%I = parent.%I', child_attribute.attname, parent_attribute.attname),
          ' AND '
          ORDER BY child_key.ordinality
        )
        INTO v_join_predicate
        FROM unnest(v_fk.conkey) WITH ORDINALITY AS child_key(attnum, ordinality)
        JOIN unnest(v_fk.confkey) WITH ORDINALITY AS parent_key(attnum, ordinality)
          USING (ordinality)
        JOIN pg_attribute AS child_attribute
          ON child_attribute.attrelid = v_fk.conrelid
         AND child_attribute.attnum = child_key.attnum
        JOIN pg_attribute AS parent_attribute
          ON parent_attribute.attrelid = v_fk.confrelid
         AND parent_attribute.attnum = parent_key.attnum;

        v_relation_name := format('%I.%I', v_fk.child_schema, v_fk.child_name);
        EXECUTE format(
          'INSERT INTO pg_temp.exported_account_purge_rows(relation_id, row_tid, depth) '
          'SELECT $1, child.ctid, $2 FROM %s AS child '
          'JOIN %s AS parent ON %s WHERE parent.ctid = $3 '
          'ON CONFLICT (relation_id, row_tid) DO NOTHING',
          v_relation_name,
          format('%I.%I', v_fk.parent_schema, v_fk.parent_name),
          v_join_predicate
        )
        USING v_fk.conrelid, v_parent.depth + 1, v_parent.row_tid;
      END LOOP;

      FOR v_column IN
        SELECT attribute.attname
        FROM pg_index AS primary_index
        JOIN LATERAL unnest(primary_index.indkey) WITH ORDINALITY AS key_column(attnum, ordinality)
          ON TRUE
        JOIN pg_attribute AS attribute
          ON attribute.attrelid = primary_index.indrelid
         AND attribute.attnum = key_column.attnum
        WHERE primary_index.indrelid = v_parent.relation_id
          AND primary_index.indisprimary
          AND attribute.atttypid = 'uuid'::REGTYPE
      LOOP
        SELECT
          relation_namespace.nspname AS parent_schema,
          relation_row.relname AS parent_name
          INTO v_relation
        FROM pg_class AS relation_row
        JOIN pg_namespace AS relation_namespace
          ON relation_namespace.oid = relation_row.relnamespace
        WHERE relation_row.oid = v_parent.relation_id;

        EXECUTE format(
          'INSERT INTO pg_temp.exported_account_purge_rows(relation_id, row_tid, depth) '
          'SELECT $1, ledger.ctid, $2 FROM public.financial_ledger AS ledger '
          'JOIN %I.%I AS parent ON parent.ctid = $3 '
          'WHERE ledger.source_id = parent.%I '
          'ON CONFLICT (relation_id, row_tid) DO NOTHING',
          v_relation.parent_schema,
          v_relation.parent_name,
          v_column.attname
        )
        USING 'public.financial_ledger'::REGCLASS::OID,
          v_parent.depth + 1,
          v_parent.row_tid;
      END LOOP;
    END LOOP;

    FOR v_relation IN
      SELECT DISTINCT
        target.relation_id,
        relation_namespace.nspname AS relation_schema,
        relation_row.relname AS relation_name
      FROM pg_temp.exported_account_purge_rows AS target
      JOIN pg_class AS relation_row ON relation_row.oid = target.relation_id
      JOIN pg_namespace AS relation_namespace
        ON relation_namespace.oid = relation_row.relnamespace
    LOOP
      v_bucket := CASE
        WHEN v_relation.relation_name = 'worker_deliverables'
          THEN 'nexora-project-files'
        ELSE 'nexora-private-files'
      END;

      FOR v_column IN
        SELECT attribute.attname
        FROM pg_attribute AS attribute
        WHERE attribute.attrelid = v_relation.relation_id
          AND attribute.attnum > 0
          AND NOT attribute.attisdropped
          AND attribute.attname IN ('file_path', 'storage_path', 'object_path', 'evidence_path')
      LOOP
        EXECUTE format(
          'SELECT COALESCE(jsonb_agg(DISTINCT jsonb_build_object(''bucket'', %L, ''path'', row_data.%I::TEXT)), ''[]''::JSONB) '
          'FROM %I.%I AS row_data '
          'JOIN pg_temp.exported_account_purge_rows AS target '
          'ON target.relation_id = $1 AND target.row_tid = row_data.ctid '
          'WHERE NULLIF(row_data.%I::TEXT, '''') IS NOT NULL',
          v_bucket,
          v_column.attname,
          v_relation.relation_schema,
          v_relation.relation_name,
          v_column.attname
        )
        INTO v_new_storage_objects
        USING v_relation.relation_id;
        v_storage_objects := v_storage_objects || COALESCE(v_new_storage_objects, '[]'::JSONB);
      END LOOP;
    END LOOP;

    UPDATE public.exported_account_purge_queue
    SET storage_objects = v_storage_objects,
        updated_at = NOW()
    WHERE user_id = p_user_id;

    -- Permit only this privileged purge transaction to delete immutable audit/ledger rows.
    PERFORM set_config(
      'nexora.exported_account_purge',
      (SELECT token FROM private.exported_account_purge_guard LIMIT 1),
      TRUE
    );

    FOR v_fk IN
      SELECT
        constraint_row.conrelid,
        constraint_row.conkey,
        relation_namespace.nspname AS relation_schema,
        relation_row.relname AS relation_name
      FROM pg_constraint AS constraint_row
      JOIN pg_class AS relation_row ON relation_row.oid = constraint_row.conrelid
      JOIN pg_namespace AS relation_namespace
        ON relation_namespace.oid = relation_row.relnamespace
      WHERE constraint_row.contype = 'f'
        AND constraint_row.conrelid = constraint_row.confrelid
        AND constraint_row.conrelid IN (
          SELECT DISTINCT relation_id
          FROM pg_temp.exported_account_purge_rows
        )
    LOOP
      SELECT
        bool_and(NOT attribute.attnotnull),
        string_agg(format('%I = NULL', attribute.attname), ', ' ORDER BY key_column.ordinality)
        INTO v_nullable, v_set_clause
      FROM unnest(v_fk.conkey) WITH ORDINALITY AS key_column(attnum, ordinality)
      JOIN pg_attribute AS attribute
        ON attribute.attrelid = v_fk.conrelid
       AND attribute.attnum = key_column.attnum;

      IF v_nullable THEN
        EXECUTE format(
          'UPDATE %I.%I SET %s WHERE ctid IN ('
          'SELECT row_tid FROM pg_temp.exported_account_purge_rows WHERE relation_id = $1)',
          v_fk.relation_schema,
          v_fk.relation_name,
          v_set_clause
        )
        USING v_fk.conrelid;
      END IF;
    END LOOP;

    FOR v_relation IN
      SELECT target.relation_id
      FROM pg_temp.exported_account_purge_rows AS target
      GROUP BY target.relation_id
      ORDER BY MAX(target.depth) DESC
    LOOP
      SELECT
        relation_namespace.nspname AS relation_schema,
        relation_row.relname AS relation_name
        INTO v_parent
      FROM pg_class AS relation_row
      JOIN pg_namespace AS relation_namespace
        ON relation_namespace.oid = relation_row.relnamespace
      WHERE relation_row.oid = v_relation.relation_id;

      EXECUTE format(
        'DELETE FROM %I.%I WHERE ctid IN ('
        'SELECT row_tid FROM pg_temp.exported_account_purge_rows WHERE relation_id = $1)',
        v_parent.relation_schema,
        v_parent.relation_name
      )
      USING v_relation.relation_id;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'eligible', TRUE,
    'storage_objects', v_storage_objects
  );
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_exported_account_purge(UUID, TEXT, UUID[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_exported_account_purge(UUID, TEXT, UUID[])
  TO service_role;

REVOKE ALL ON FUNCTION public.purge_exported_account_data(UUID, TEXT)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_exported_account_data(UUID, TEXT)
  TO service_role;

COMMIT;
