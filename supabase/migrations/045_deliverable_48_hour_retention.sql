ALTER TABLE public.worker_deliverables
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS worker_deliverables_expiration
  ON public.worker_deliverables (expires_at)
  WHERE customer_visible = TRUE
    AND deleted_at IS NULL;

CREATE OR REPLACE FUNCTION public.set_deliverable_retention()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.review_status = 'APPROVED'
     AND NEW.customer_visible = TRUE
     AND NEW.deleted_at IS NULL
     AND (OLD.review_status IS DISTINCT FROM NEW.review_status
          OR OLD.customer_visible IS DISTINCT FROM NEW.customer_visible
          OR NEW.expires_at IS NULL) THEN
    NEW.approved_at := COALESCE(NEW.approved_at, NOW());
    NEW.expires_at := NEW.approved_at + INTERVAL '48 hours';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS worker_deliverables_retention ON public.worker_deliverables;
CREATE TRIGGER worker_deliverables_retention
  BEFORE UPDATE ON public.worker_deliverables
  FOR EACH ROW
  EXECUTE FUNCTION public.set_deliverable_retention();

UPDATE public.worker_deliverables
SET
  approved_at = COALESCE(approved_at, submitted_at, created_at),
  expires_at = COALESCE(
    expires_at,
    COALESCE(submitted_at, created_at) + INTERVAL '48 hours'
  )
WHERE review_status = 'APPROVED'
  AND customer_visible = TRUE
  AND deleted_at IS NULL;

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
          SELECT 1
          FROM public.worker_projects wp
          WHERE wp.assigned_worker_id = auth.uid()
            AND storage.objects.name LIKE ('projects/' || wp.id::text || '/%')
        )
      )
      OR EXISTS (
        SELECT 1
        FROM public.worker_deliverables d
        JOIN public.worker_projects wp ON wp.id = d.project_id
        WHERE wp.customer_id = auth.uid()
          AND d.file_path = storage.objects.name
          AND d.review_status = 'APPROVED'
          AND d.customer_visible = TRUE
          AND d.deleted_at IS NULL
          AND d.expires_at > NOW()
      )
    )
  );
