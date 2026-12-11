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
  });
});
