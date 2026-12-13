-- Preserve mandatory AAL2 MFA for every staff role.
CREATE OR REPLACE FUNCTION public.is_active_employee_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND public.is_account_active(auth.uid())
    AND public.get_user_role(auth.uid()) IN ('ADMIN', 'FINANCE', 'HR', 'WORKER')
    AND public.current_aal() = 'aal2'
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.require_mfa_reset = FALSE
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_active_employee_staff() TO authenticated;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role = ur.role
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = auth.uid()
      AND p.account_status = 'ACTIVE'
      AND rp.permission = p_permission
      AND (
        ur.role = 'CUSTOMER'
        OR (
          ur.role IN ('ADMIN', 'FINANCE', 'HR', 'WORKER', 'SUPER_ADMIN')
          AND public.current_aal() = 'aal2'
          AND p.require_mfa_reset = FALSE
        )
      )
  );
$$;

DROP POLICY IF EXISTS employee_profiles_select ON public.employee_profiles;
CREATE POLICY employee_profiles_select ON public.employee_profiles
  FOR SELECT TO authenticated
  USING (
    (auth.uid() = user_id AND public.is_active_employee_staff())
    OR public.has_permission('hr:manage_employees')
    OR public.is_super_admin_aal2()
  );
DROP POLICY IF EXISTS payroll_select ON public.hr_payroll_records;
CREATE POLICY payroll_select ON public.hr_payroll_records
  FOR SELECT TO authenticated
  USING (
    (employee_id = auth.uid() AND public.is_active_employee_staff())
    OR public.has_permission('hr:calculate_payroll')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS leave_select ON public.hr_leave_records;
CREATE POLICY leave_select ON public.hr_leave_records
  FOR SELECT TO authenticated
  USING (
    (employee_id = auth.uid() AND public.is_active_employee_staff())
    OR public.has_permission('hr:manage_leave')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS worker_projects_select ON public.worker_projects;
CREATE POLICY worker_projects_select ON public.worker_projects
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR (
      assigned_worker_id = auth.uid()
      AND public.is_active_employee_staff()
    )
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS deliverables_select ON public.worker_deliverables;
CREATE POLICY deliverables_select ON public.worker_deliverables
  FOR SELECT TO authenticated
  USING (
    (worker_id = auth.uid() AND public.is_active_employee_staff())
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.customer_id = auth.uid()
    )
    OR public.has_permission('deliverables:approve')
    OR public.is_super_admin_aal2()
  );

DROP POLICY IF EXISTS nexora_storage_worker_deliverables ON storage.objects;
CREATE POLICY nexora_storage_worker_deliverables ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'nexora-private-files'
    AND (
      public.is_active_employee_staff()
      OR public.is_super_admin_aal2()
    )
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
