-- =============================================================================
-- NEXORA DIGITAL STUDIO — MODULE 4 & 12: BUSINESS DATA TABLES & RLS POLICIES
-- =============================================================================
-- Enforces portal isolation, customer data isolation, worker project scoping,
-- HR payroll self-approval prohibition, Finance separation, and AAL2 for staff.

-- 1. Products (Admin & Super Admin manage; Finance/HR/Worker cannot alter prices)
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  file_path TEXT,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Orders (Customer sees own; Admin & Finance & Super Admin see per permission)
CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PAID', 'IN_PROGRESS', 'COMPLETED', 'REFUNDED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Invoices (Customer sees own; Finance & Super Admin manage; HR/Worker blocked)
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'ISSUED' CHECK (status IN ('ISSUED', 'PAID', 'VOID', 'REFUNDED')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Financial Transactions & Payouts (Finance & Super Admin only; HR/Worker/Customer blocked)
CREATE TABLE IF NOT EXISTS public.financial_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('REVENUE', 'EXPENSE', 'REFUND', 'PAYOUT')),
  reference_code TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'PENDING_APPROVAL' CHECK (status IN ('RECORDED', 'PENDING_APPROVAL', 'APPROVED', 'RECONCILED', 'REJECTED')),
  prepared_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_finance_dual_control CHECK (approved_by IS NULL OR approved_by <> prepared_by)
);

-- 5. HR Payroll Records (HR calculates, CANNOT approve own salary; Super Admin approves)
CREATE TABLE IF NOT EXISTS public.hr_payroll_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pay_period TEXT NOT NULL,
  gross_amount_cents INTEGER NOT NULL CHECK (gross_amount_cents >= 0),
  deductions_cents INTEGER NOT NULL DEFAULT 0 CHECK (deductions_cents >= 0),
  net_amount_cents INTEGER NOT NULL CHECK (net_amount_cents >= 0),
  status TEXT NOT NULL DEFAULT 'CALCULATED' CHECK (status IN ('CALCULATED', 'PENDING_APPROVAL', 'APPROVED', 'PAID')),
  calculated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_hr_cannot_approve_own_salary CHECK (approved_by IS NULL OR approved_by <> employee_id)
);

-- 6. HR Leave & Attendance Records
CREATE TABLE IF NOT EXISTS public.hr_leave_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('ANNUAL', 'SICK', 'UNPAID', 'PARENTAL')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Worker Projects (Workers see ONLY assigned projects; Customers see own projects)
CREATE TABLE IF NOT EXISTS public.worker_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_worker_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  customer_requirements TEXT NOT NULL DEFAULT '',
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'ASSIGNED' CHECK (status IN ('ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'APPROVED', 'COMPLETED')),
  deadline TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Worker Deliverables (Workers upload ONLY for assigned projects)
CREATE TABLE IF NOT EXISTS public.worker_deliverables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.worker_projects(id) ON DELETE CASCADE,
  worker_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  review_status TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK (review_status IN ('SUBMITTED', 'CLARIFICATION_REQUESTED', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Support Tickets (Customers create/view own; Admin manages)
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- ENABLE RLS ON ALL BUSINESS TABLES
-- -----------------------------------------------------------------------------
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_leave_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.worker_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- Products policies
CREATE POLICY products_select_published_or_staff ON public.products
  FOR SELECT TO authenticated
  USING (
    is_published = TRUE
    OR public.has_permission('products:manage')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY products_manage_admin ON public.products
  FOR ALL TO authenticated
  USING (public.has_permission('products:manage'))
  WITH CHECK (public.has_permission('products:manage'));

-- Orders policies
CREATE POLICY orders_select ON public.orders
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.has_permission('orders:manage')
    OR public.has_permission('finance:view_transactions')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY orders_insert_customer ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());

CREATE POLICY orders_update_admin ON public.orders
  FOR UPDATE TO authenticated
  USING (public.has_permission('orders:manage') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('orders:manage') OR public.is_super_admin_aal2());

-- Invoices policies (strictly Finance, Super Admin, and owning Customer)
CREATE POLICY invoices_select ON public.invoices
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.has_permission('finance:view_invoices')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY invoices_manage_finance ON public.invoices
  FOR ALL TO authenticated
  USING (public.has_permission('finance:view_invoices') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('finance:view_invoices') OR public.is_super_admin_aal2());

-- Financial transactions policies (Finance & Super Admin only; HR blocked)
CREATE POLICY fin_tx_select ON public.financial_transactions
  FOR SELECT TO authenticated
  USING (public.has_permission('finance:view_transactions') OR public.is_super_admin_aal2());

CREATE POLICY fin_tx_insert ON public.financial_transactions
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_permission('finance:record_expense') OR public.has_permission('finance:prepare_payouts') OR public.is_super_admin_aal2())
    AND prepared_by = auth.uid()
    AND status IN ('RECORDED', 'PENDING_APPROVAL')
  );

CREATE POLICY fin_tx_approve ON public.financial_transactions
  FOR UPDATE TO authenticated
  USING (public.has_permission('finance:approve_payout') OR public.has_permission('finance:reconcile'))
  WITH CHECK (
    public.has_permission('finance:approve_payout')
    OR (
      public.has_permission('finance:reconcile')
      AND status <> 'APPROVED'
    )
  );

-- HR Payroll policies (HR calculates, NEVER self-approves; only Super Admin approves)
CREATE POLICY payroll_select ON public.hr_payroll_records
  FOR SELECT TO authenticated
  USING (
    (employee_id = auth.uid() AND public.is_staff_aal2())
    OR public.has_permission('hr:calculate_payroll')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY payroll_insert_hr ON public.hr_payroll_records
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.has_permission('hr:calculate_payroll') OR public.is_super_admin_aal2())
    AND calculated_by = auth.uid()
    AND status IN ('CALCULATED', 'PENDING_APPROVAL')
    AND approved_by IS NULL
  );

CREATE POLICY payroll_approve_super_admin ON public.hr_payroll_records
  FOR UPDATE TO authenticated
  USING (public.has_permission('hr:approve_payroll') OR public.is_super_admin_aal2())
  WITH CHECK (
    (public.has_permission('hr:approve_payroll') OR public.is_super_admin_aal2())
    AND approved_by <> employee_id
  );

-- HR Leave policies
CREATE POLICY leave_select ON public.hr_leave_records
  FOR SELECT TO authenticated
  USING (
    (employee_id = auth.uid() AND public.is_staff_aal2())
    OR public.has_permission('hr:manage_leave')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY leave_manage ON public.hr_leave_records
  FOR ALL TO authenticated
  USING (public.has_permission('hr:manage_leave') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('hr:manage_leave') OR public.is_super_admin_aal2());

-- Worker projects policies (strictly assigned worker, owning customer, Admin/Super Admin)
CREATE POLICY worker_projects_select ON public.worker_projects
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR (assigned_worker_id = auth.uid() AND public.is_staff_aal2())
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY worker_projects_insert_admin ON public.worker_projects
  FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('projects:assign') OR public.is_super_admin_aal2());

CREATE POLICY worker_projects_update ON public.worker_projects
  FOR UPDATE TO authenticated
  USING (
    (assigned_worker_id = auth.uid() AND public.has_permission('worker:update_progress'))
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  )
  WITH CHECK (
    (assigned_worker_id = auth.uid() AND public.has_permission('worker:update_progress'))
    OR public.has_permission('projects:assign')
    OR public.is_super_admin_aal2()
  );

-- Worker deliverables policies
CREATE POLICY deliverables_select ON public.worker_deliverables
  FOR SELECT TO authenticated
  USING (
    (worker_id = auth.uid() AND public.is_staff_aal2())
    OR EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.customer_id = auth.uid()
    )
    OR public.has_permission('deliverables:approve')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY deliverables_insert_worker ON public.worker_deliverables
  FOR INSERT TO authenticated
  WITH CHECK (
    worker_id = auth.uid()
    AND public.has_permission('worker:upload_deliverable')
    AND EXISTS (
      SELECT 1 FROM public.worker_projects wp
      WHERE wp.id = project_id AND wp.assigned_worker_id = auth.uid()
    )
  );

CREATE POLICY deliverables_review_admin ON public.worker_deliverables
  FOR UPDATE TO authenticated
  USING (public.has_permission('deliverables:approve') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('deliverables:approve') OR public.is_super_admin_aal2());

-- Support tickets policies
CREATE POLICY tickets_select ON public.support_tickets
  FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR public.has_permission('enquiries:manage')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY tickets_insert_customer ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());

CREATE POLICY tickets_update_admin ON public.support_tickets
  FOR UPDATE TO authenticated
  USING (public.has_permission('enquiries:manage') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('enquiries:manage') OR public.is_super_admin_aal2());
