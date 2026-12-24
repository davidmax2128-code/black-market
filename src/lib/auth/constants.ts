import type { AppRole, Permission, PortalMetadata, PortalType, StaffRole } from "@/lib/types/auth";

export const STAFF_ROLES: readonly StaffRole[] = [
  "SUPER_ADMIN",
  "FINANCE",
  "WORKER",
] as const;

export const CUSTOMER_REMEMBER_COOKIE = "nexora_customer_remember";
export const CUSTOMER_REMEMBER_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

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
    description: "Central business, operations, finance, and security control.",
    accentHex: "#8B5CF6",
    allowedRoles: ["SUPER_ADMIN"],
    allowSelfRegistration: false,
  },
  FINANCE: {
    id: "FINANCE",
    slug: "finance",
    name: "Finance Portal",
    badge: "FINANCE & TREASURY",
    loginPath: "/finance/login",
    dashboardPath: "/finance",
    description: "Secure access to financial records and reconciliation tools.",
    accentHex: "#22D3EE",
    allowedRoles: ["SUPER_ADMIN", "FINANCE"],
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
    dashboardPath: "/customer/dashboard",
    description: "Your Orders, Projects and Digital Products.",
    accentHex: "#1677FF",
    allowedRoles: ["CUSTOMER", "SUPER_ADMIN"],
    allowSelfRegistration: true,
  },
};

export const ROLE_TO_DEFAULT_PORTAL: Record<AppRole, PortalType> = {
  SUPER_ADMIN: "SUPER_ADMIN",
  FINANCE: "FINANCE",
  WORKER: "WORKER",
  CUSTOMER: "CUSTOMER",
};

export const ROLE_PERMISSIONS_MATRIX: Record<AppRole, readonly Permission[]> = {
  SUPER_ADMIN: [
    "portal:admin",
    "portal:security",
    "portal:finance",
    "portal:worker",
    "worker:view_assigned_projects",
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
    "settings:website",
    "portal:customer",
    "customer:profile",
    "customer:orders",
    "customer:downloads",
    "customer:tickets",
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
    "directories:manage",
  ],
  WORKER: [
    "portal:worker",
    "worker:view_assigned_projects",
    "worker:claim_projects",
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
  "/worker",
  "/customer",
  "/auth",
  "/settings",
] as const;
