-- Customer-provided requirement files for newly placed orders.
-- Existing order_files delivery/download behavior remains unchanged.

DROP POLICY IF EXISTS order_files_customer_requirement_insert ON public.order_files;
CREATE POLICY order_files_customer_requirement_insert ON public.order_files
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (select auth.uid())
    AND kind = 'REQUIREMENT'
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_files.order_id
        AND o.customer_id = (select auth.uid())
        AND o.status IN ('PENDING', 'PAID')
    )
  );

CREATE INDEX IF NOT EXISTS order_files_order_kind_created
  ON public.order_files (order_id, kind, created_at DESC);

DROP POLICY IF EXISTS nexora_storage_customer_requirements_insert ON storage.objects;
CREATE POLICY nexora_storage_customer_requirements_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'nexora-private-files'
    AND name LIKE ('requirements/' || (select auth.uid())::text || '/%')
  );
