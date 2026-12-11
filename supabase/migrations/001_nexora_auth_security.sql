-- =============================================================================
-- NEXORA DIGITAL STUDIO — MODULE 1 & 10: CENTRALIZED AUTH, RBAC, MFA & AUDIT DB
-- =============================================================================
-- Run in Supabase SQL Editor or via `supabase db push`.
-- Designed for PostgreSQL 15+ on Supabase with auth.users integration.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. ENUMERATIONS
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM (
    'SUPER_ADMIN',
    'ADMIN',
    'FINANCE',
    'HR',
    'WORKER',
    'CUSTOMER'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.account_status AS ENUM (
    'ACTIVE',
    'SUSPENDED',
    'PENDING_RECOVERY',
    'DEACTIVATED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.portal_type AS ENUM (
    'SUPER_ADMIN',
    'ADMIN',
    'FINANCE',
    'HR',
    'WORKER',
    'CUSTOMER'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.invitation_status AS ENUM (
    'PENDING',
    'REDEEMED',
    'EXPIRED',
    'REVOKED'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 2. CORE IDENTITY & SECURITY TABLES
-- -----------------------------------------------------------------------------

-- 2.1 profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  account_status public.account_status NOT NULL DEFAULT 'ACTIVE',
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_enrolled_at TIMESTAMPTZ,
  mfa_verified_at TIMESTAMPTZ,
  require_mfa_reset BOOLEAN NOT NULL DEFAULT FALSE,
  require_account_recovery BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  last_login_portal public.portal_type,
  last_login_ip TEXT,
  last_login_user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.2 user_roles (strictly protected; one authoritative role per user)
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'CUSTOMER',
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.3 role_permissions (authoritative RBAC matrix)
CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role public.app_role NOT NULL,
  permission TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role, permission)
);

-- 2.4 employee_profiles (staff-specific metadata, never created on self-signup)
CREATE TABLE IF NOT EXISTS public.employee_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  employee_code TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL,
  job_title TEXT NOT NULL DEFAULT '',
  employment_status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (employment_status IN ('ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TERMINATED')),
  workspace_email TEXT,
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  hired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.5 customer_profiles (isolated customer records)
CREATE TABLE IF NOT EXISTS public.customer_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_name TEXT,
  phone TEXT,
  billing_address JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.6 staff_invitations (single-use hashed token, email-bound, role-locked)
CREATE TABLE IF NOT EXISTS public.staff_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  assigned_role public.app_role NOT NULL CHECK (assigned_role IN ('ADMIN', 'FINANCE', 'HR', 'WORKER', 'SUPER_ADMIN')),
  department TEXT NOT NULL DEFAULT 'Operations',
  job_title TEXT NOT NULL DEFAULT 'Staff Member',
  workspace_domain_hint TEXT,
  status public.invitation_status NOT NULL DEFAULT 'PENDING',
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  expires_at TIMESTAMPTZ NOT NULL,
  redeemed_at TIMESTAMPTZ,
  redeemed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_invitations_email ON public.staff_invitations (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_staff_invitations_status ON public.staff_invitations (status, expires_at);

-- 2.7 mfa_security_events
CREATE TABLE IF NOT EXISTS public.mfa_security_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'ENROLLMENT_STARTED',
    'ENROLLMENT_COMPLETED',
    'CHALLENGE_CREATED',
    'VERIFICATION_SUCCEEDED',
    'VERIFICATION_FAILED',
    'RECOVERY_CODE_GENERATED',
    'RECOVERY_CODE_USED',
    'FACTOR_REMOVED',
    'ADMIN_MFA_RESET_INITIATED',
    'ADMIN_MFA_RESET_COMPLETED'
  )),
  factor_id TEXT,
  aal_level TEXT,
  ip_address TEXT,
  user_agent TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mfa_events_user ON public.mfa_security_events (user_id, created_at DESC);

-- 2.8 mfa_recovery_codes (stores ONLY SHA-256 hashes, single-use)
CREATE TABLE IF NOT EXISTS public.mfa_recovery_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, code_hash)
);

-- 2.9 login_events
CREATE TABLE IF NOT EXISTS public.login_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  email TEXT NOT NULL,
  portal public.portal_type NOT NULL,
  auth_method TEXT NOT NULL CHECK (auth_method IN ('PASSWORD', 'GOOGLE_OAUTH', 'TOTP_MFA', 'RECOVERY_CODE', 'INVITE_REDEEM')),
  success BOOLEAN NOT NULL,
  failure_reason TEXT,
  aal_level TEXT,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_events_created ON public.login_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_events_user ON public.login_events (user_id, created_at DESC);

-- 2.10 active_sessions (server-tracked sessions for idle/absolute timeout & revocation)
CREATE TABLE IF NOT EXISTS public.active_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  session_token_hash TEXT NOT NULL UNIQUE,
  portal public.portal_type NOT NULL,
  device_info TEXT NOT NULL DEFAULT 'Unknown Device',
  ip_address TEXT,
  user_agent TEXT,
  aal_level TEXT NOT NULL DEFAULT 'aal1' CHECK (aal_level IN ('aal1', 'aal2')),
  mfa_verified_at TIMESTAMPTZ,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  idle_timeout_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 minutes'),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '12 hours'),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_active_sessions_user ON public.active_sessions (user_id, revoked_at, expires_at);

-- 2.11 audit_logs (immutable security & privilege audit trail)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_account_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_resource TEXT,
  previous_value JSONB,
  new_value JSONB,
  ip_address TEXT,
  user_agent TEXT,
  request_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_id, created_at DESC);

-- 2.12 security_alerts
CREATE TABLE IF NOT EXISTS public.security_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  category TEXT NOT NULL,
  message TEXT NOT NULL,
  target_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved_at TIMESTAMPTZ,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2.13 account_recovery_requests
CREATE TABLE IF NOT EXISTS public.account_recovery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recovery_type TEXT NOT NULL CHECK (recovery_type IN ('PASSWORD_RESET', 'MFA_RESET', 'IDENTITY_VERIFICATION')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'COMPLETED', 'REJECTED')),
  requested_ip TEXT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -----------------------------------------------------------------------------
-- 3. SEED ROLE PERMISSIONS (MODULE 4)
-- -----------------------------------------------------------------------------
INSERT INTO public.role_permissions (role, permission, description) VALUES
  -- SUPER_ADMIN: full business & security control
  ('SUPER_ADMIN', 'portal:admin', 'Access Admin & Super Admin portal'),
  ('SUPER_ADMIN', 'portal:security', 'Access Security Management Dashboard'),
  ('SUPER_ADMIN', 'portal:finance', 'Access Finance portal'),
  ('SUPER_ADMIN', 'portal:hr', 'Access HR portal'),
  ('SUPER_ADMIN', 'portal:worker', 'Access Worker portal'),
  ('SUPER_ADMIN', 'users:invite_staff', 'Create and invite employees'),
  ('SUPER_ADMIN', 'users:assign_role', 'Assign non-super-admin employee roles'),
  ('SUPER_ADMIN', 'users:assign_super_admin', 'Grant or revoke Super Admin privileges'),
  ('SUPER_ADMIN', 'users:suspend', 'Suspend or reactivate user accounts'),
  ('SUPER_ADMIN', 'sessions:revoke', 'Revoke active user sessions'),
  ('SUPER_ADMIN', 'mfa:reset_employee', 'Initiate authorized employee MFA reset'),
  ('SUPER_ADMIN', 'security:view_audit', 'View immutable security audit logs'),
  ('SUPER_ADMIN', 'security:manage_alerts', 'Manage security alerts and recovery requests'),
  ('SUPER_ADMIN', 'products:manage', 'Create, edit, and price products'),
  ('SUPER_ADMIN', 'orders:manage', 'Manage all customer orders'),
  ('SUPER_ADMIN', 'finance:approve_payout', 'Approve sensitive financial payouts'),
  ('SUPER_ADMIN', 'hr:approve_payroll', 'Approve staff payroll runs'),
  ('SUPER_ADMIN', 'settings:website', 'Configure website settings'),

  -- ADMIN: operations & delivery without merchant secrets / full payroll / auth control
  ('ADMIN', 'portal:admin', 'Access Admin operational portal'),
  ('ADMIN', 'products:manage', 'Manage products, prices, descriptions, and files'),
  ('ADMIN', 'orders:manage', 'Manage customer orders'),
  ('ADMIN', 'services:manage', 'Manage studio services'),
  ('ADMIN', 'projects:assign', 'Assign projects to workers'),
  ('ADMIN', 'enquiries:manage', 'Manage customer enquiries'),
  ('ADMIN', 'deliverables:approve', 'Review and approve worker deliverables'),
  ('ADMIN', 'content:manage', 'Manage permitted website content'),

  -- FINANCE: financial operations & reconciliation
  ('FINANCE', 'portal:finance', 'Access Finance portal'),
  ('FINANCE', 'finance:view_transactions', 'View verified transactions'),
  ('FINANCE', 'finance:reconcile', 'Reconcile payments and review revenue'),
  ('FINANCE', 'finance:view_invoices', 'View and issue invoices'),
  ('FINANCE', 'finance:record_expense', 'Record business expenses'),
  ('FINANCE', 'finance:reports', 'Prepare financial reports'),
  ('FINANCE', 'finance:review_refunds', 'Review refund requests'),
  ('FINANCE', 'finance:prepare_payouts', 'Prepare payout records (requires approval)'),

  -- HR: employee lifecycle without self-salary approval or unrestricted customer txns
  ('HR', 'portal:hr', 'Access HR portal'),
  ('HR', 'hr:manage_employees', 'View and manage employee records'),
  ('HR', 'hr:manage_attendance', 'Manage employee attendance'),
  ('HR', 'hr:manage_leave', 'Manage employee leave records'),
  ('HR', 'hr:manage_docs', 'Manage staff documentation'),
  ('HR', 'hr:calculate_payroll', 'Calculate payroll records (cannot approve own salary)'),
  ('HR', 'hr:performance', 'Manage employee performance records'),

  -- WORKER: assigned projects & deliverables only
  ('WORKER', 'portal:worker', 'Access Worker portal'),
  ('WORKER', 'worker:view_assigned_projects', 'View assigned projects and requirements'),
  ('WORKER', 'worker:update_progress', 'Update assigned task progress'),
  ('WORKER', 'worker:upload_deliverable', 'Upload and submit deliverables'),

  -- CUSTOMER: self-service only
  ('CUSTOMER', 'portal:customer', 'Access Customer portal'),
  ('CUSTOMER', 'customer:profile', 'Manage personal profile'),
  ('CUSTOMER', 'customer:orders', 'View personal orders and invoices'),
  ('CUSTOMER', 'customer:downloads', 'Access entitled digital downloads'),
  ('CUSTOMER', 'customer:tickets', 'Create support tickets and track personal projects')
ON CONFLICT (role, permission) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. SECURITY HELPER FUNCTIONS & TRIGGERS
-- -----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_user_roles_updated_at
  BEFORE UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_employee_profiles_updated_at
  BEFORE UPDATE ON public.employee_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER trg_customer_profiles_updated_at
  BEFORE UPDATE ON public.customer_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Immutable audit_logs protection
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'NEXORA SECURITY VIOLATION: audit_logs records are strictly immutable and cannot be modified or deleted.';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- Authoritative role lookup
CREATE OR REPLACE FUNCTION public.get_user_role(p_user_id UUID)
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = p_user_id;
$$;

-- Account status verification
CREATE OR REPLACE FUNCTION public.is_account_active(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT account_status = 'ACTIVE' FROM public.profiles WHERE id = p_user_id),
    FALSE
  );
$$;

-- Current Supabase JWT Authentication Assurance Level (aal1 vs aal2)
CREATE OR REPLACE FUNCTION public.current_aal()
RETURNS TEXT
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(auth.jwt() ->> 'aal', 'aal1');
$$;

-- Checks whether caller is active staff AND has satisfied AAL2 MFA
CREATE OR REPLACE FUNCTION public.is_staff_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND public.is_account_active(auth.uid())
    AND public.get_user_role(auth.uid()) IN ('SUPER_ADMIN', 'ADMIN', 'FINANCE', 'HR', 'WORKER')
    AND public.current_aal() = 'aal2';
$$;

-- Checks whether caller is an active Super Admin at AAL2
CREATE OR REPLACE FUNCTION public.is_super_admin_aal2()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND public.is_account_active(auth.uid())
    AND public.get_user_role(auth.uid()) = 'SUPER_ADMIN'
    AND public.current_aal() = 'aal2';
$$;

-- Granular permission check (staff ALWAYS require AAL2)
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
        OR public.current_aal() = 'aal2'
      )
  );
$$;

-- Guard user_roles against non-Super-Admin changes and self-role-escalation
CREATE OR REPLACE FUNCTION public.enforce_user_role_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role public.app_role;
BEGIN
  -- Service role (auth.uid() IS NULL in direct DB/service context) is allowed for controlled backend provisioning
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  v_caller_role := public.get_user_role(auth.uid());

  IF v_caller_role IS DISTINCT FROM 'SUPER_ADMIN' OR public.current_aal() IS DISTINCT FROM 'aal2' THEN
    RAISE EXCEPTION 'NEXORA SECURITY VIOLATION: Only an AAL2-verified Super Admin may assign or modify roles.';
  END IF;

  IF NEW.user_id = auth.uid() AND OLD.role IS DISTINCT FROM NEW.role THEN
    RAISE EXCEPTION 'NEXORA SECURITY VIOLATION: Users cannot alter their own privilege level.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_user_role_security ON public.user_roles;
CREATE TRIGGER trg_enforce_user_role_security
  BEFORE INSERT OR UPDATE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_user_role_security();

-- -----------------------------------------------------------------------------
-- 5. ENABLE ROW LEVEL SECURITY & DEFINE POLICIES
-- -----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mfa_security_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mfa_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.active_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_recovery_requests ENABLE ROW LEVEL SECURITY;

-- profiles: owner can view own profile; Super Admin (AAL2) can view/update all; HR (AAL2) can view staff profiles
CREATE POLICY profiles_select_own ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.is_super_admin_aal2());

CREATE POLICY profiles_update_own_safe ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id OR public.is_super_admin_aal2())
  WITH CHECK (
    public.is_super_admin_aal2()
    OR (
      auth.uid() = id
      AND account_status = (SELECT p.account_status FROM public.profiles p WHERE p.id = auth.uid())
      AND require_mfa_reset = (SELECT p.require_mfa_reset FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

-- user_roles: user can read own role; ONLY Super Admin AAL2 can write (and trigger enforces too)
CREATE POLICY user_roles_select ON public.user_roles
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2());

CREATE POLICY user_roles_insert_super_admin ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.is_super_admin_aal2());

CREATE POLICY user_roles_update_super_admin ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

CREATE POLICY user_roles_delete_super_admin ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.is_super_admin_aal2() AND user_id <> auth.uid());

-- role_permissions: readable by authenticated users for UI capability hints; writable only by Super Admin AAL2
CREATE POLICY role_permissions_select ON public.role_permissions
  FOR SELECT TO authenticated
  USING (TRUE);

CREATE POLICY role_permissions_manage ON public.role_permissions
  FOR ALL TO authenticated
  USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

-- employee_profiles: employee sees own; HR (AAL2) and Super Admin (AAL2) manage
CREATE POLICY employee_profiles_select ON public.employee_profiles
  FOR SELECT TO authenticated
  USING (
    (auth.uid() = user_id AND public.is_staff_aal2())
    OR public.has_permission('hr:manage_employees')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY employee_profiles_write ON public.employee_profiles
  FOR ALL TO authenticated
  USING (public.has_permission('hr:manage_employees') OR public.is_super_admin_aal2())
  WITH CHECK (public.has_permission('hr:manage_employees') OR public.is_super_admin_aal2());

-- customer_profiles: customer sees/updates ONLY own record; Admin/Super Admin AAL2 may view/manage
CREATE POLICY customer_profiles_select ON public.customer_profiles
  FOR SELECT TO authenticated
  USING (
    auth.uid() = user_id
    OR public.has_permission('orders:manage')
    OR public.is_super_admin_aal2()
  );

CREATE POLICY customer_profiles_insert_own ON public.customer_profiles
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY customer_profiles_update_own ON public.customer_profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2())
  WITH CHECK (auth.uid() = user_id OR public.is_super_admin_aal2());

-- staff_invitations: strictly Super Admin AAL2
CREATE POLICY staff_invitations_super_admin ON public.staff_invitations
  FOR ALL TO authenticated
  USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

-- mfa_security_events: owner reads own; Super Admin AAL2 reads all
CREATE POLICY mfa_events_select ON public.mfa_security_events
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2());

-- mfa_recovery_codes: strictly server/service_role only (no direct client reads of hashes)
CREATE POLICY mfa_recovery_codes_deny_client ON public.mfa_recovery_codes
  FOR ALL TO authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

-- login_events: owner sees own; Super Admin AAL2 sees all
CREATE POLICY login_events_select ON public.login_events
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2());

-- active_sessions: owner sees/revokes own; Super Admin AAL2 sees/revokes all
CREATE POLICY active_sessions_select ON public.active_sessions
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2());

CREATE POLICY active_sessions_update ON public.active_sessions
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2())
  WITH CHECK (auth.uid() = user_id OR public.is_super_admin_aal2());

-- audit_logs: ONLY Super Admin AAL2 can read; NO client updates/deletes
CREATE POLICY audit_logs_select_super_admin ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_super_admin_aal2());

-- security_alerts: ONLY Super Admin AAL2
CREATE POLICY security_alerts_super_admin ON public.security_alerts
  FOR ALL TO authenticated
  USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());

-- account_recovery_requests: owner sees own; Super Admin AAL2 sees/approves all
CREATE POLICY recovery_requests_select ON public.account_recovery_requests
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_super_admin_aal2());

CREATE POLICY recovery_requests_insert_own ON public.account_recovery_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY recovery_requests_manage_super_admin ON public.account_recovery_requests
  FOR UPDATE TO authenticated
  USING (public.is_super_admin_aal2())
  WITH CHECK (public.is_super_admin_aal2());
