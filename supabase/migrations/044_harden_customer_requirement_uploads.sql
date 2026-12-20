-- Tighten direct customer requirement-file uploads for the private bucket.

UPDATE storage.buckets
SET
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
    'image/webp',
    'text/plain',
    'application/zip'
  ]
WHERE id = 'nexora-private-files';

DROP POLICY IF EXISTS order_files_customer_requirement_insert ON public.order_files;
CREATE POLICY order_files_customer_requirement_insert ON public.order_files
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = (select auth.uid())
    AND kind = 'REQUIREMENT'
    AND file_path LIKE (
      'requirements/' ||
      (select auth.uid())::text ||
      '/' || order_files.order_id::text ||
      '/%'
    )
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id = order_files.order_id
        AND o.customer_id = (select auth.uid())
        AND o.status IN ('PENDING', 'PAID')
    )
  );

DROP POLICY IF EXISTS nexora_storage_customer_requirements_insert ON storage.objects;
CREATE POLICY nexora_storage_customer_requirements_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'nexora-private-files'
    AND split_part(name, '/', 1) = 'requirements'
    AND split_part(name, '/', 2) = (select auth.uid())::text
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      WHERE o.id::text = split_part(storage.objects.name, '/', 3)
        AND o.customer_id = (select auth.uid())
        AND o.status IN ('PENDING', 'PAID')
    )
  );

DROP POLICY IF EXISTS nexora_storage_customer_requirements_select ON storage.objects;
CREATE POLICY nexora_storage_customer_requirements_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'nexora-private-files'
    AND EXISTS (
      SELECT 1
      FROM public.order_files f
      JOIN public.orders o ON o.id = f.order_id
      WHERE f.file_path = storage.objects.name
        AND f.kind = 'REQUIREMENT'
        AND f.uploaded_by = (select auth.uid())
        AND o.customer_id = (select auth.uid())
    )
  );
