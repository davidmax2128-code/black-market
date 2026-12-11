import { describe, expect, it, vi } from "vitest";
import { buildAuthContext } from "./helpers/mock-supabase";

vi.mock("server-only", () => ({}));

const authState = {
  currentContext: buildAuthContext({ role: "CUSTOMER" }),
};

vi.mock("@/lib/auth/guards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guards")>();
  return {
    ...actual,
    requireApiAuth: async (options = {}) =>
      actual.evaluateAuthorization(authState.currentContext, options),
  };
});

const mockAdminDb = {
  from: (table: string) => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => {
          if (table === "hr_payroll_records") {
            return { data: { employee_id: "hr-self-1" }, error: null };
          }
          return { data: null, error: null };
        },
      }),
    }),
  }),
};

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => mockAdminDb,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: "proj-other", assigned_worker_id: "worker-B" },
            error: null,
          }),
        }),
      }),
    }),
  }),
}));

import { evaluateAuthorization } from "@/lib/auth/guards";
import { POST as securityPost } from "@/app/api/admin/security/route";
import { POST as productsPost } from "@/app/api/portals/admin/products/route";
import { POST as financePost } from "@/app/api/portals/finance/transactions/route";
import { POST as hrPost } from "@/app/api/portals/hr/payroll/route";
import { PATCH as workerPatch } from "@/app/api/portals/worker/projects/route";

describe("MODULE 12 — ROLE-BASED ACCESS CONTROL (RBAC)", () => {
  it("blocks Customer from accessing Admin, Finance, HR, and Worker portals", () => {
    const customer = buildAuthContext({ role: "CUSTOMER" });

    for (const portal of ["ADMIN", "FINANCE", "HR", "WORKER"] as const) {
      const decision = evaluateAuthorization(customer, { portal });
      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.status).toBe(403);
        expect(decision.code).toBe("FORBIDDEN_PORTAL");
      }
    }
  });

  it("blocks Worker from accessing other worker tasks and Finance portal", async () => {
    const workerA = buildAuthContext({
      userId: "worker-A",
      role: "WORKER",
      aal: "aal2",
    });

    const financeDecision = evaluateAuthorization(workerA, {
      portal: "FINANCE",
    });
    expect(financeDecision.allowed).toBe(false);
    if (!financeDecision.allowed) {
      expect(financeDecision.status).toBe(403);
    }

    authState.currentContext = workerA;
    const req = new Request("http://localhost:3000/api/portals/worker/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        projectId: "11111111-1111-4111-8111-111111111111",
        progressPercent: 80,
        status: "IN_PROGRESS",
      }),
    });
    const res = await workerPatch(req);
    expect(res.status).toBe(403);
  });

  it("blocks HR from accessing protected Finance operations and approving own salary", async () => {
    const hr = buildAuthContext({
      userId: "hr-self-1",
      role: "HR",
      aal: "aal2",
    });
    authState.currentContext = hr;

    const finReq = new Request(
      "http://localhost:3000/api/portals/finance/transactions",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "prepare_record",
          transactionType: "PAYOUT",
          referenceCode: "PAY-001",
          amountCents: 10000,
          description: "Unauthorized HR payout",
        }),
      }
    );
    const finRes = await financePost(finReq);
    expect(finRes.status).toBe(403);

    // HR attempting to approve payroll (and own salary)
    const payrollReq = new Request(
      "http://localhost:3000/api/portals/hr/payroll",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_payroll",
          payrollId: "22222222-2222-4222-8222-222222222222",
        }),
      }
    );
    const payrollRes = await hrPost(payrollReq);
    expect(payrollRes.status).toBe(403);

    // Even Super Admin cannot approve their own payroll record
    authState.currentContext = buildAuthContext({
      userId: "hr-self-1",
      role: "SUPER_ADMIN",
      aal: "aal2",
    });
    const selfApproveReq = new Request(
      "http://localhost:3000/api/portals/hr/payroll",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "approve_payroll",
          payrollId: "22222222-2222-4222-8222-222222222222",
        }),
      }
    );
    const selfApproveRes = await hrPost(selfApproveReq);
    expect(selfApproveRes.status).toBe(403);
  });

  it("blocks Finance from modifying product pricing or assigning roles", async () => {
    authState.currentContext = buildAuthContext({
      role: "FINANCE",
      aal: "aal2",
    });

    const prodReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: "design-kit",
          name: "Design Kit",
          priceCents: 100,
        }),
      }
    );
    expect((await productsPost(prodReq)).status).toBe(403);

    const roleReq = new Request("http://localhost:3000/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign_role",
        targetUserId: "33333333-3333-4333-8333-333333333333",
        newRole: "SUPER_ADMIN",
      }),
    });
    expect((await securityPost(roleReq)).status).toBe(403);
  });

  it("blocks ordinary Admin from Super Admin security & privilege changes", async () => {
    authState.currentContext = buildAuthContext({
      role: "ADMIN",
      aal: "aal2",
    });

    const promoteReq = new Request("http://localhost:3000/api/admin/security", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "assign_role",
        targetUserId: "33333333-3333-4333-8333-333333333333",
        newRole: "SUPER_ADMIN",
      }),
    });
    const res = await securityPost(promoteReq);
    expect(res.status).toBe(403);
  });
});
