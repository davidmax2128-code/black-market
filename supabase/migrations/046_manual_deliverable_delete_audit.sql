CREATE INDEX IF NOT EXISTS worker_deliverables_deleted_visible
  ON public.worker_deliverables (deleted_at, customer_visible)
  WHERE deleted_at IS NOT NULL;
