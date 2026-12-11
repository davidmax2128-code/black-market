-- =============================================================================
-- NEXORA DIGITAL STUDIO — PRIVATE STORAGE RLS & INITIAL SUPER ADMIN BOOTSTRAP
-- =============================================================================

-- 1. Create private bucket for digital products and worker deliverables
INSERT INTO storage.buckets (id, name, public)
VALUES ('nexora-private-files', 'nexora-private-files', FALSE)
ON CONFLICT (id) DO NOTHING;

-- Customers can download ONLY files linked to their PAID/COMPLETED orders
CREATE POLICY nexora_storage_customer_downloads ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'nexora-private-files'
    AND (
      EXISTS (
        SELECT 1
        FROM public.orders o
        JOIN public.products p ON p.id = o.product_id
        WHERE o.customer_id = auth.uid()
          AND o.status IN ('PAID', 'COMPLETED')
          AND p.file_path = storage.objects.name
      )
      OR public.has_permission('products:manage')
      OR public.is_super_admin_aal2()
    )
  );

-- Workers can upload/view deliverables ONLY in their assigned project prefix: deliverables/<project_id>/...
CREATE POLICY nexora_storage_worker_deliverables ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'nexora-private-files'
    AND public.is_staff_aal2()
    AND EXISTS (
      SELECT 1
      FROM public.worker_projects wp
      WHERE wp.assigned_worker_id = auth.uid()
        AND storage.objects.name LIKE ('deliverables/' || wp.id::text || '/%')
    )
  )
  WITH CHECK (
    bucket_id = 'nexora-private-files'
    AND public.has_permission('worker:upload_deliverable')
    AND EXISTS (
      SELECT 1
      FROM public.worker_projects wp
      WHERE wp.assigned_worker_id = auth.uid()
        AND storage.objects.name LIKE ('deliverables/' || wp.id::text || '/%')
    )
  );

-- 2. Controlled Initial Super Admin Bootstrap Function
-- Can ONLY succeed if NO SUPER_ADMIN exists yet in user_roles.
-- Prevents creating backdoors or secondary unapproved Super Admins.
CREATE OR REPLACE FUNCTION public.bootstrap_initial_super_admin(
  p_user_id UUID,
  p_email TEXT,
  p_full_name TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_super_admin INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_existing_super_admin
  FROM public.user_roles
  WHERE role = 'SUPER_ADMIN';

  IF v_existing_super_admin > 0 THEN
    RAISE EXCEPTION 'BOOTSTRAP DENIED: An initial Super Admin already exists. Additional Super Admins must be invited and granted privileges by an AAL2-verified Super Admin.';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, account_status)
  VALUES (p_user_id, LOWER(p_email), p_full_name, 'ACTIVE')
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    account_status = 'ACTIVE';

  INSERT INTO public.user_roles (user_id, role, assigned_by)
  VALUES (p_user_id, 'SUPER_ADMIN', p_user_id)
  ON CONFLICT (user_id) DO UPDATE SET
    role = 'SUPER_ADMIN';

  INSERT INTO public.employee_profiles (user_id, employee_code, department, job_title, invited_by)
  VALUES (p_user_id, 'NEX-SA-001', 'Executive Security', 'Principal Super Administrator', p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.audit_logs (actor_id, action, target_account_id, target_resource, new_value)
  VALUES (
    p_user_id,
    'INITIAL_SUPER_ADMIN_BOOTSTRAPPED',
    p_user_id,
    'user_roles',
    jsonb_build_object('role', 'SUPER_ADMIN', 'email', LOWER(p_email))
  );
END;
$$;
