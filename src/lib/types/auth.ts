export type AppRole =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "FINANCE"
  | "HR"
  | "WORKER"
  | "CUSTOMER";

export type StaffRole = Exclude<AppRole, "CUSTOMER">;

export type PortalType =
  | "SUPER_ADMIN"
  | "ADMIN"
  | "FINANCE"
  | "WORKER"
  | "CUSTOMER";

export type AccountStatus =
  | "ACTIVE"
  | "SUSPENDED"
  | "PENDING_RECOVERY"
  | "DEACTIVATED";

export type AalLevel = "aal1" | "aal2";

export type Permission =
  | "portal:admin"
  | "portal:security"
  | "portal:finance"
  | "portal:hr"
  | "portal:worker"
  | "portal:customer"
  | "users:invite_staff"
  | "users:assign_role"
  | "users:assign_super_admin"
  | "users:suspend"
  | "sessions:revoke"
  | "mfa:reset_employee"
  | "security:view_audit"
  | "security:manage_alerts"
  | "products:manage"
  | "orders:manage"
  | "services:manage"
  | "projects:assign"
  | "enquiries:manage"
  | "deliverables:approve"
  | "content:manage"
  | "finance:view_transactions"
  | "finance:reconcile"
  | "finance:view_invoices"
  | "finance:record_expense"
  | "finance:reports"
  | "finance:review_refunds"
  | "finance:prepare_payouts"
  | "finance:approve_payout"
  | "hr:manage_employees"
  | "hr:manage_attendance"
  | "hr:manage_leave"
  | "hr:manage_docs"
  | "hr:calculate_payroll"
  | "hr:approve_payroll"
  | "hr:performance"
  | "worker:view_assigned_projects"
  | "worker:update_progress"
  | "worker:upload_deliverable"
  | "customer:profile"
  | "customer:orders"
  | "customer:downloads"
  | "customer:tickets"
  | "settings:website";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url: string | null;
  account_status: AccountStatus;
  mfa_enabled: boolean;
  mfa_enrolled_at: string | null;
  mfa_verified_at: string | null;
  require_mfa_reset: boolean;
  require_account_recovery: boolean;
  last_login_at: string | null;
  last_login_portal: string | null;
  created_at: string;
}

export interface AuthContext {
  userId: string;
  email: string;
  profile: UserProfile;
  role: AppRole;
  permissions: Permission[];
  aal: AalLevel;
  hasVerifiedTotpFactor: boolean;
  hasFinancePasskey: boolean;
  isStaff: boolean;
  employeeStatus: "ACTIVE" | "INACTIVE" | null;
  mfaVerifiedAt: string | null;
  sessionId: string | null;
}

export interface PortalMetadata {
  id: PortalType;
  slug: string;
  name: string;
  badge: string;
  loginPath: string;
  dashboardPath: string;
  description: string;
  accentHex: string;
  allowedRoles: AppRole[];
  allowSelfRegistration: boolean;
}
