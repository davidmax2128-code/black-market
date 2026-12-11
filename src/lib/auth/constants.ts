import type { AppRole, Permission, PortalMetadata, PortalType, StaffRole } from "@/lib/types/auth";

export const STAFF_ROLES: readonly StaffRole[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "FINANCE",
  "HR",
  "WORKER",
] as const;

export const SUPER_ADMIN_EMAIL = "pauldavidson2008year@gmail.com";

export function isAuthorizedSuperAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export function isStaffRole(role: AppRole): role is StaffRole {
  return role !== "CUSTOMER";
}

export const PORTAL_CONFIG: Record<PortalType, PortalMetadata> = {
  SUPER_ADMIN: {
    id: "SUPER_ADMIN",
    slug: "super-admin",
    name: "Super Admin Portal",
    badge: "EXECUTIVE SECURITY",
    loginPath: "/super-admin/login",
    dashboardPath: "/admin",
    description: "Restricted executive governance and security control.",
    accentHex: "#8B5CF6",
    allowedRoles: ["SUPER_ADMIN"],
    allowSelfRegistration: false,
  },
  ADMIN: {
    id: "ADMIN",
    slug: "admin",
    name: "Admin Portal",
    badge: "OPERATIONS CONTROL",
    loginPath: "/admin/login",
    dashboardPath: "/admin",
    description: "Business Administration and Control.",
    accentHex: "#1677FF",
    allowedRoles: ["SUPER_ADMIN", "ADMIN"],
    allowSelfRegistration: false,
  },
  FINANCE: {
    id: "FINANCE",
    slug: "finance",
    name: "Finance Portal",
    badge: "TREASURY & RECONCILIATION",
    loginPath: "/finance/login",
    dashboardPath: "/finance",
    description: "Financial Operations and Reconciliation.",
    accentHex: "#22D3EE",
    allowedRoles: ["SUPER_ADMIN", "FINANCE"],
    allowSelfRegistration: false,
  },
  HR: {
    id: "HR",
    slug: "hr",
    name: "Human Resources Portal",
    badge: "PEOPLE OPERATIONS",
    loginPath: "/hr/login",
    dashboardPath: "/hr",
    description: "Employee Management and Operations.",
    accentHex: "#8B5CF6",
    allowedRoles: ["SUPER_ADMIN", "HR"],
    allowSelfRegistration: false,
  },
  WORKER: {
    id: "WORKER",
    slug: "worker",
    name: "Worker Portal",
    badge: "STUDIO DELIVERY",
    loginPath: "/worker/login",
    dashboardPath: "/worker",
    description: "Your Assigned Projects and Tasks.",
    accentHex: "#22D3EE",
    allowedRoles: ["SUPER_ADMIN", "WORKER"],
    allowSelfRegistration: false,
  },
  CUSTOMER: {
    id: "CUSTOMER",
    slug: "customer",
    name: "Customer Portal",
    badge: "CLIENT WORKSPACE",
    loginPath: "/customer/login",
    dashboardPath: "/customer",
    description: "Your Orders, Projects and Digital Products.",
    accentHex: "#1677FF",
    allowedRoles: ["CUSTOMER"],
    allowSelfRegistration: true,
  },
};

export const ROLE_TO_DEFAULT_PORTAL: Record<AppRole, PortalType> = {
  SUPER_ADMIN: "ADMIN",
  ADMIN: "ADMIN",
  FINANCE: "FINANCE",
  HR: "HR",
  WORKER: "WORKER",
  CUSTOMER: "CUSTOMER",
};

export const ROLE_PERMISSIONS_MATRIX: Record<AppRole, readonly Permission[]> = {
  SUPER_ADMIN: [
    "portal:admin",
    "portal:security",
    "portal:finance",
    "portal:hr",
    "portal:worker",
    "users:invite_staff",
    "users:assign_role",
    "users:assign_super_admin",
    "users:suspend",
    "sessions:revoke",
    "mfa:reset_employee",
    "security:view_audit",
    "security:manage_alerts",
    "products:manage",
    "orders:manage",
    "services:manage",
    "projects:assign",
    "enquiries:manage",
    "deliverables:approve",
    "content:manage",
    "finance:view_transactions",
    "finance:reconcile",
    "finance:view_invoices",
    "finance:record_expense",
    "finance:reports",
    "finance:review_refunds",
    "finance:prepare_payouts",
    "finance:approve_payout",
    "hr:manage_employees",
    "hr:manage_attendance",
    "hr:manage_leave",
    "hr:manage_docs",
    "hr:calculate_payroll",
    "hr:approve_payroll",
    "hr:performance",
    "settings:website",
  ],
  ADMIN: [
    "portal:admin",
    "products:manage",
    "orders:manage",
    "services:manage",
    "projects:assign",
    "enquiries:manage",
    "deliverables:approve",
    "content:manage",
  ],
  FINANCE: [
    "portal:finance",
    "finance:view_transactions",
    "finance:reconcile",
    "finance:view_invoices",
    "finance:record_expense",
    "finance:reports",
    "finance:review_refunds",
    "finance:prepare_payouts",
  ],
  HR: [
    "portal:hr",
    "hr:manage_employees",
    "hr:manage_attendance",
    "hr:manage_leave",
    "hr:manage_docs",
    "hr:calculate_payroll",
    "hr:performance",
  ],
  WORKER: [
    "portal:worker",
    "worker:view_assigned_projects",
    "worker:update_progress",
    "worker:upload_deliverable",
  ],
  CUSTOMER: [
    "portal:customer",
    "customer:profile",
    "customer:orders",
    "customer:downloads",
    "customer:tickets",
  ],
};

export const ALLOWED_REDIRECT_PREFIXES = [
  "/super-admin",
  "/admin",
  "/finance",
  "/hr",
  "/worker",
  "/customer",
  "/auth",
  "/settings",
] as const;

export const SESSION_POLICY = {
  IDLE_TIMEOUT_SECONDS: Number(process.env.SESSION_IDLE_TIMEOUT_SECONDS ?? 1800),
  ABSOLUTE_LIFETIME_SECONDS: Number(
    process.env.SESSION_ABSOLUTE_LIFETIME_SECONDS ?? 43200
  ),
  MFA_STEPUP_WINDOW_SECONDS: Number(
    process.env.MFA_STEPUP_WINDOW_SECONDS ?? 900
  ),
} as const;
