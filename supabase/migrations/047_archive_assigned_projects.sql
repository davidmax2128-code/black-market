ALTER TABLE public.worker_projects
  ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS archived_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS worker_projects_active_created_at
  ON public.worker_projects(created_at DESC)
  WHERE archived_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_worker_project_archived(
  p_project_id UUID,
  p_actor_id UUID,
  p_archived BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_archived_at TIMESTAMPTZ;
BEGIN
  IF NOT public.is_account_active(p_actor_id)
     OR public.get_user_role(p_actor_id) <> 'SUPER_ADMIN' THEN
    RAISE EXCEPTION 'Only an active Super Admin may archive projects.';
  END IF;

  SELECT archived_at
    INTO v_archived_at
  FROM public.worker_projects
  WHERE id = p_project_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project not found.';
  END IF;

  IF p_archived = (v_archived_at IS NOT NULL) THEN
    RETURN;
  END IF;

  UPDATE public.worker_projects
  SET archived_at = CASE WHEN p_archived THEN NOW() ELSE NULL END,
      archived_by = CASE WHEN p_archived THEN p_actor_id ELSE NULL END,
      updated_at = NOW()
  WHERE id = p_project_id;

  INSERT INTO public.worker_activity_logs(project_id, actor_id, action, details)
  VALUES (
    p_project_id,
    p_actor_id,
    CASE WHEN p_archived THEN 'PROJECT_ARCHIVED' ELSE 'PROJECT_RESTORED' END,
    jsonb_build_object('archived', p_archived)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_worker_project_archived(UUID, UUID, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_worker_project_archived(UUID, UUID, BOOLEAN)
  TO service_role;

DROP POLICY IF EXISTS worker_projects_select ON public.worker_projects;
CREATE POLICY worker_projects_select ON public.worker_projects
  FOR SELECT TO authenticated
  USING (
    (assigned_worker_id = auth.uid() AND archived_at IS NULL AND public.is_worker_aal2())
    OR (customer_id = auth.uid() AND archived_at IS NULL)
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS deliverables_scoped_select ON public.worker_deliverables;
CREATE POLICY deliverables_scoped_select ON public.worker_deliverables
  FOR SELECT TO authenticated
  USING (
    (public.is_worker_aal2() AND EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL
    ))
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.customer_id = auth.uid()
        AND wp.archived_at IS NULL
        AND review_status = 'APPROVED' AND customer_visible = TRUE
    )
    OR public.has_permission('deliverables:approve')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS project_requirements_participant_select ON public.project_requirements;
CREATE POLICY project_requirements_participant_select ON public.project_requirements
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS milestones_participant_access ON public.project_milestones;
CREATE POLICY milestones_participant_access ON public.project_milestones
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.customer_id = auth.uid()
        AND wp.archived_at IS NULL AND customer_visible = TRUE
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS tasks_participant_select ON public.project_tasks;
CREATE POLICY tasks_participant_select ON public.project_tasks
  FOR SELECT TO authenticated
  USING (
    (assigned_worker_id = auth.uid() AND public.is_worker_aal2() AND EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL
    ))
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS task_updates_participant_select ON public.task_updates;
CREATE POLICY task_updates_participant_select ON public.task_updates
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS project_messages_participant_access ON public.project_messages;
CREATE POLICY project_messages_participant_access ON public.project_messages
  FOR SELECT TO authenticated
  USING (
    message_type <> 'CUSTOMER'
    AND (
      EXISTS (
        SELECT 1 FROM public.worker_projects wp
        WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
          AND wp.archived_at IS NULL AND public.is_worker_aal2()
      )
      OR public.has_permission('projects:assign')
      OR public.is_super_admin_aal2()
    )
    OR (
      message_type = 'CUSTOMER'
      AND (
        EXISTS (
          SELECT 1 FROM public.worker_projects wp
          WHERE wp.id = project_id AND wp.customer_id = auth.uid()
            AND wp.archived_at IS NULL
        )
        OR public.has_permission('projects:assign')
        OR public.is_super_admin_aal2()
      )
    )
  );

DROP POLICY IF EXISTS customer_updates_participant_select ON public.customer_project_updates;
CREATE POLICY customer_updates_participant_select ON public.customer_project_updates
  FOR SELECT TO authenticated
  USING (
    (status = 'APPROVED' AND EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.customer_id = auth.uid()
        AND wp.archived_at IS NULL
    ))
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS reviews_staff_select ON public.deliverable_reviews;
CREATE POLICY reviews_staff_select ON public.deliverable_reviews
  FOR SELECT TO authenticated
  USING (
    public.has_permission('deliverables:approve')
    OR public.is_super_admin_aal2()
    OR EXISTS (
      SELECT 1 FROM public.worker_deliverables d
      JOIN public.worker_projects wp ON wp.id = d.project_id
      WHERE d.id = deliverable_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
  );

DROP POLICY IF EXISTS task_attachments_worker_select ON public.task_attachments;
CREATE POLICY task_attachments_worker_select ON public.task_attachments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS activity_participant_select ON public.worker_activity_logs;
CREATE POLICY activity_participant_select ON public.worker_activity_logs
  FOR SELECT TO authenticated
  USING (
    actor_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
        AND wp.archived_at IS NULL AND public.is_worker_aal2()
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS nexora_storage_project_files_select ON storage.objects;
CREATE POLICY nexora_storage_project_files_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'nexora-project-files'
    AND (
      public.has_permission('deliverables:approve')
      OR public.is_super_admin_aal2()
      OR (
        public.is_worker_aal2()
        AND EXISTS (
          SELECT 1 FROM public.worker_projects wp
          WHERE wp.assigned_worker_id = auth.uid()
            AND wp.archived_at IS NULL
            AND storage.objects.name LIKE ('projects/' || wp.id::TEXT || '/%')
        )
      )
      OR EXISTS (
        SELECT 1
        FROM public.worker_deliverables d
        JOIN public.worker_projects wp ON wp.id = d.project_id
        WHERE wp.customer_id = auth.uid()
          AND wp.archived_at IS NULL
          AND d.file_path = storage.objects.name
          AND d.review_status = 'APPROVED'
          AND d.customer_visible = TRUE
      )
    )
  );

DROP POLICY IF EXISTS nexora_storage_worker_deliverables_select ON storage.objects;
CREATE POLICY nexora_storage_worker_deliverables_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'nexora-private-files'
    AND (
      (public.is_worker_aal2()
       AND EXISTS (
         SELECT 1 FROM public.worker_projects wp
         WHERE wp.assigned_worker_id = auth.uid()
           AND wp.archived_at IS NULL
           AND storage.objects.name LIKE ('deliverables/' || wp.id::TEXT || '/%')
       ))
      OR public.has_permission('deliverables:approve')
      OR public.is_super_admin_aal2()
    )
  );
