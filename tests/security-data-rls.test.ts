import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { sanitizeLogPayload } from "@/lib/auth/audit";
import { evaluateAuthorization } from "@/lib/auth/guards";
import { sanitizeRedirectPath } from "@/lib/auth/security-utils";
import { buildAuthContext } from "./helpers/mock-supabase";

vi.mock("server-only", () => ({}));

describe("MODULE 12 — DATA SECURITY, OPEN REDIRECT, LOG HYGIENE & RLS SCHEMA CONTRACT", () => {
  it("denies unauthenticated access to protected APIs and enforces strict customer/worker isolation", () => {
    // Unauthenticated access -> 401
    const unauth = evaluateAuthorization(null, {
      portal: "CUSTOMER",
      requiredPermission: "customer:orders",
    });
    expect(unauth.allowed).toBe(false);
    if (!unauth.allowed) expect(unauth.status).toBe(401);

    // Customer cannot access Admin, Finance, HR, Worker, or assign roles
    const customer = buildAuthContext({ role: "CUSTOMER" });
    expect(
      evaluateAuthorization(customer, { requiredPermission: "users:assign_role" })
    ).toMatchObject({ allowed: false, status: 403 });
    expect(
      evaluateAuthorization(customer, {
        requiredPermission: "finance:view_invoices",
      })
    ).toMatchObject({ allowed: false, status: 403 });

    // Worker cannot access invoices or deliverables approval or private admin files
    const worker = buildAuthContext({ role: "WORKER", aal: "aal2" });
    expect(
      evaluateAuthorization(worker, {
        requiredPermission: "finance:view_invoices",
      })
    ).toMatchObject({ allowed: false, status: 403 });
    expect(
      evaluateAuthorization(worker, {
        requiredPermission: "deliverables:approve",
      })
    ).toMatchObject({ allowed: false, status: 403 });
  });

  it("blocks open redirect attacks and unsafe URL schemes", () => {
    expect(sanitizeRedirectPath("https://evil.com/phish", "/customer")).toBe(
      "/customer"
    );
    expect(sanitizeRedirectPath("//evil.com/phish", "/customer")).toBe(
      "/customer"
    );
    expect(sanitizeRedirectPath("javascript:alert(1)", "/customer")).toBe(
      "/customer"
    );
    expect(sanitizeRedirectPath("/\\evil.com", "/customer")).toBe("/customer");
    expect(sanitizeRedirectPath("/unlisted/path", "/customer")).toBe(
      "/customer"
    );
    expect(sanitizeRedirectPath("/admin/security", "/admin")).toBe(
      "/admin/security"
    );
  });

  it("redacts passwords, OAuth secrets, TOTP secrets, and recovery codes from audit logs", () => {
    const sanitized = sanitizeLogPayload({
      email: "user@nexoradigital.studio",
      password: "MySecretPassword",
      totp_secret: "JBSWY3DPEHPK3PXP",
      oauth_secret: "google-secret-xyz",
      recovery_code: "ABCD-1234-EFGH",
      nested: {
        client_secret: "hidden",
        safe_field: "allowed",
      },
    });

    expect(sanitized?.password).toBe("[REDACTED]");
    expect(sanitized?.totp_secret).toBe("[REDACTED]");
    expect(sanitized?.oauth_secret).toBe("[REDACTED]");
    expect(sanitized?.recovery_code).toBe("[REDACTED]");
    expect(
      (sanitized?.nested as Record<string, unknown>)?.client_secret
    ).toBe("[REDACTED]");
    expect((sanitized?.nested as Record<string, unknown>)?.safe_field).toBe(
      "allowed"
    );
  });

  it("verifies Row Level Security, immutable audit logs, role-escalation triggers, and private storage policies in SQL migrations", () => {
    const migrationsDir = path.resolve(process.cwd(), "supabase/migrations");
    const sql001 = fs.readFileSync(
      path.join(migrationsDir, "001_nexora_auth_security.sql"),
      "utf8"
    );
    const sql002 = fs.readFileSync(
      path.join(migrationsDir, "002_nexora_business_tables_rls.sql"),
      "utf8"
    );
    const sql003 = fs.readFileSync(
      path.join(migrationsDir, "003_storage_and_bootstrap.sql"),
      "utf8"
    );
    const sql013 = fs.readFileSync(
      path.join(migrationsDir, "013_worker_project_workflow.sql"),
      "utf8"
    );
    const sql012 = fs.readFileSync(
      path.join(migrationsDir, "012_employee_roles_require_aal2.sql"),
      "utf8"
    );
    const sql014 = fs.readFileSync(
      path.join(migrationsDir, "014_project_notification_realtime.sql"),
      "utf8"
    );
    const sql015 = fs.readFileSync(
      path.join(migrationsDir, "015_worker_access_without_totp.sql"),
      "utf8"
    );
    const sql016 = fs.readFileSync(
      path.join(migrationsDir, "016_project_communication.sql"),
      "utf8"
    );
    const sql020 = fs.readFileSync(
      path.join(migrationsDir, "020_worker_contact_management.sql"),
      "utf8"
    );
    const sql021 = fs.readFileSync(
      path.join(migrationsDir, "021_customer_contact_management.sql"),
      "utf8"
    );

    const requiredRlsTables = [
      "public.profiles",
      "public.user_roles",
      "public.role_permissions",
      "public.employee_profiles",
      "public.customer_profiles",
      "public.staff_invitations",
      "public.mfa_security_events",
      "public.mfa_recovery_codes",
      "public.login_events",
      "public.active_sessions",
      "public.audit_logs",
      "public.products",
      "public.orders",
      "public.invoices",
      "public.financial_transactions",
      "public.hr_payroll_records",
      "public.worker_projects",
      "public.worker_deliverables",
    ];

    const combinedSql = `${sql001}\n${sql002}\n${sql003}`;
    for (const table of requiredRlsTables) {
      expect(combinedSql).toContain(
        `ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`
      );
    }

    // Immutable audit_logs protection
    expect(sql001).toContain("trg_audit_logs_immutable");
    expect(sql001).toContain("BEFORE UPDATE OR DELETE ON public.audit_logs");

    // Role modification trigger + AAL2 requirement
    expect(sql001).toContain("trg_enforce_user_role_security");
    expect(sql001).toContain("public.current_aal() = 'aal2'");

    // HR self-salary approval prohibition & Finance dual control
    expect(sql002).toContain("chk_hr_cannot_approve_own_salary");
    expect(sql002).toContain("chk_finance_dual_control");

    // Customer & Worker isolation policies
    expect(sql002).toContain("customer_id = auth.uid()");
    expect(sql002).toContain("assigned_worker_id = auth.uid()");

    // Private storage bucket policies
    expect(sql003).toContain("nexora-private-files");
    expect(sql003).toContain("nexora_storage_customer_downloads");
    expect(sql003).toContain("nexora_storage_worker_deliverables");

    // Staff permissions and employee data access require AAL2.
    expect(sql012).toContain("public.is_active_employee_staff()");
    expect(sql012).toContain(
      "ur.role IN ('ADMIN', 'FINANCE', 'HR', 'WORKER', 'SUPER_ADMIN')"
    );
    expect(sql012).toContain("public.current_aal() = 'aal2'");
    expect(sql012).not.toContain("SET require_mfa_reset = FALSE");

    // Paid development fulfilment is payment-verified and worker-scoped.
    expect(sql013).toContain("queue_verified_development_order");
    expect(sql013).toContain("i.order_id = o.id AND i.status = 'PAID'");
    expect(sql013).toContain("wt.transaction_type = 'ORDER_PAYMENT'");
    expect(sql013).toContain("wt.status = 'COMPLETED'");
    expect(sql013).toContain("public.is_worker_aal2()");
    expect(sql013).toContain("assigned_worker_id = auth.uid()");
    expect(sql013).toContain("worker_projects_order_id_unique");
    expect(sql013).toContain("Duplicate worker_projects.order_id values");
    expect(sql013).toContain("customer_visible = TRUE");
    expect(sql014).toContain("supabase_realtime");
    expect(sql014).toContain("project_notifications");
    expect(sql013).toContain("project_notifications_recipient_select");
    expect(sql015).toContain("SELECT public.is_active_worker()");
    expect(sql015).toContain("ur.role = 'WORKER'");
    expect(sql015).toContain("public.current_aal() = 'aal2'");
    expect(sql013).toContain("SET assigned_worker_id = p_worker_id, updated_at = NOW()");
    expect(sql013).toContain("'REASSIGNED_FROM:'");
    expect(sql013).toContain("REVOKE INSERT, UPDATE, DELETE ON public.project_fulfillment_queue");
    expect(sql013).toContain("DROP POLICY IF EXISTS nexora_storage_project_files_insert");
    expect(sql013).toContain("'IN_PROGRESS', 'WAITING_FOR_INFORMATION', 'BLOCKED'");
    expect(sql016).toContain("project_id UUID NOT NULL UNIQUE");
    expect(sql016).toContain("trg_sync_project_conversation");
    expect(sql016).toContain("'CUSTOMER_VISIBLE', 'ADMIN_WORKER_INTERNAL', 'ADMIN_INTERNAL'");
    expect(sql016).toContain("visibility = 'CUSTOMER_VISIBLE'");
    expect(sql016).toContain("visibility IN ('CUSTOMER_VISIBLE', 'ADMIN_WORKER_INTERNAL')");
    expect(sql016).toContain("public.is_worker_aal2()");
    expect(sql016).toContain("consume_project_message_rate_limit");
    expect(sql016).toContain("RETURN v_message_count <= 30");
    expect(sql016).toContain("project_messages");

    expect(sql020).toContain("ALTER TABLE public.employee_contact_details ENABLE ROW LEVEL SECURITY;");
    expect(sql020).toContain("ALTER TABLE public.employee_phone_verification_send_events ENABLE ROW LEVEL SECURITY;");
    expect(sql020).toContain("OR public.has_permission('finance:reports')");
    expect(sql020).toContain("public.is_super_admin_aal2()");
    expect(sql020).toContain("employee_phone_verification_select");
    expect(sql020).toContain("employee_profile_change_history_select");
    expect(sql020).toContain("TO service_role");
    expect(sql020).toContain("employee_phone_verification_send_events");
    expect(sql020).not.toMatch(/\b(?:otp_code|verification_code)\b/i);
    const pendingContactPolicy = sql020
      .split("CREATE POLICY employee_phone_verification_select")[1]
      ?.split(";")[0] ?? "";
    expect(pendingContactPolicy).not.toContain("finance:reports");
    const historyPolicy = sql020
      .split("CREATE POLICY employee_profile_change_history_select")[1]
      ?.split(";")[0] ?? "";
    expect(historyPolicy).not.toContain("finance:reports");

    expect(sql021).toContain("ALTER TABLE public.customer_contact_details ENABLE ROW LEVEL SECURITY;");
    expect(sql021).toContain("ALTER TABLE public.customer_phone_pending ENABLE ROW LEVEL SECURITY;");
    expect(sql021).toContain("public.has_permission('finance:reports')");
    expect(sql021).toContain("public.is_super_admin_aal2()");
    expect(sql021).toContain("customer_contact_access_logs");
    expect(sql021).toContain("'ASSIGNED_PROJECT'");
    expect(sql021).toContain("orders_require_verified_customer_phone");
    expect(sql021).toContain("A verified customer phone number is required");
    expect(sql021).toContain("DROP POLICY IF EXISTS orders_select");
    const pendingPhonePolicy = sql021
      .split("CREATE POLICY customer_phone_pending_select")[1]
      ?.split(";")[0] ?? "";
    expect(pendingPhonePolicy).not.toContain("finance:reports");
    expect(pendingPhonePolicy).not.toContain("'WORKER'");
    const verifiedContactPolicy = sql021
      .split("CREATE POLICY customer_contact_details_select")[1]
      ?.split(";")[0] ?? "";
    expect(verifiedContactPolicy).toContain("finance:reports");
    expect(verifiedContactPolicy).toContain("phone_verified_at IS NOT NULL");
    expect(verifiedContactPolicy).not.toContain("'WORKER'");

    const workerProjectRoute = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/portals/worker/projects/[projectId]/route.ts"),
      "utf8"
    );
    expect(workerProjectRoute).toContain('.eq("assigned_worker_id", decision.context.userId)');
    expect(workerProjectRoute).toContain("customer_contact_access_logs");
    expect(workerProjectRoute).toContain("customer_phone:");
  });

  it("denies inactive Workers even when their session has AAL2", () => {
    const inactiveWorker = buildAuthContext({
      role: "WORKER",
      aal: "aal2",
      employeeStatus: "INACTIVE",
    });

    expect(
      evaluateAuthorization(inactiveWorker, {
        portal: "WORKER",
        requiredPermission: "worker:view_assigned_projects",
      })
    ).toMatchObject({
      allowed: false,
      status: 403,
      code: "EMPLOYEE_INACTIVE",
    });
  });

  it("restricts refund account data and configures serverless-safe rate limiting", () => {
    const migration = fs.readFileSync(
      path.join(
        process.cwd(),
        "supabase/migrations/023_distributed_rate_limits_and_financial_privacy.sql"
      ),
      "utf8"
    );
    const safeView =
      migration.split("CREATE VIEW public.customer_refund_request_status")[1] ?? "";

    expect(migration).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS wallet_transactions_utr_unique"
    );
    expect(migration).toContain("lower(btrim(utr))");
    expect(migration).toContain(
      "REVOKE SELECT ON TABLE public.refund_requests FROM PUBLIC, anon, authenticated"
    );
    expect(safeView).toContain("WHERE user_id = (SELECT auth.uid())");
    expect(safeView).not.toContain("bank_account_number");
    expect(safeView).not.toContain("bank_account_name");
    expect(safeView).not.toContain("bank_ifsc");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("consume_api_rate_limit");
  });
});
