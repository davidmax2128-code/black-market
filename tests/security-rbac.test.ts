import { afterEach, describe, expect, it, vi } from "vitest";
import { buildAuthContext } from "./helpers/mock-supabase";

vi.mock("server-only", () => ({}));

const authState = {
  currentContext: buildAuthContext({ role: "CUSTOMER" }),
};
afterEach(() => {
  vi.unstubAllEnvs();
  authState.currentContext = buildAuthContext({ role: "CUSTOMER" });
});
const invitationMocks = vi.hoisted(() => ({
  createStaffInvitation: vi.fn(),
  revokeStaffInvitation: vi.fn(),
}));

vi.mock("@/lib/auth/guards", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/guards")>();
  return {
    ...actual,
    requireApiAuth: vi.fn(async (options = {}) =>
      actual.evaluateAuthorization(authState.currentContext, options)
    ),
  };
});

vi.mock("@/lib/auth/invitations", () => invitationMocks);

const mockAdminDb = {
  from: (table: string) => {
    const query = {
      eq: () => query,
      is: () => query,
      maybeSingle: async () => {
        if (table === "hr_payroll_records") {
          return { data: { employee_id: "hr-self-1" }, error: null };
        }
        return { data: null, error: null };
      },
    };
    return { select: () => query };
  },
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

import { evaluateAuthorization, requireApiAuth } from "@/lib/auth/guards";
import { POST as securityPost } from "@/app/api/admin/security/route";
import { POST as productsPost } from "@/app/api/portals/admin/products/route";
import { PATCH as productsPatch } from "@/app/api/portals/admin/products/route";
import { DELETE as productsDelete } from "@/app/api/portals/admin/products/route";
import { PATCH as workerPatch } from "@/app/api/portals/worker/projects/route";

describe("MODULE 12 — ROLE-BASED ACCESS CONTROL (RBAC)", () => {
  it("blocks Customer from accessing Super Admin and Worker portals", () => {
    const customer = buildAuthContext({ role: "CUSTOMER" });

    for (const portal of ["SUPER_ADMIN", "WORKER"] as const) {
      const decision = evaluateAuthorization(customer, { portal });
      expect(decision.allowed).toBe(false);
      if (!decision.allowed) {
        expect(decision.status).toBe(403);
        expect(decision.code).toBe("FORBIDDEN_PORTAL");
      }
    }
  });

  it("allows Super Admin to view the Worker portal without granting Worker actions", () => {
    vi.stubEnv("SUPER_ADMIN_EMAIL", "super.admin@example.com");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "mock-anon-key");
    const worker = buildAuthContext({ role: "WORKER", employeeStatus: "ACTIVE" });
    const superAdmin = buildAuthContext({
      role: "SUPER_ADMIN",
      email: "super.admin@example.com",
    });

    expect(
      evaluateAuthorization(worker, {
        portal: "WORKER",
        requiredPermission: "worker:claim_projects",
      }).allowed
    ).toBe(true);
    expect(
      evaluateAuthorization(superAdmin, {
        portal: "WORKER",
        requiredPermission: "worker:view_assigned_projects",
      }).allowed
    ).toBe(true);
    expect(
      evaluateAuthorization(superAdmin, {
        portal: "WORKER",
        requiredPermission: "worker:update_progress",
      })
    ).toMatchObject({
      allowed: false,
      code: "FORBIDDEN_PERMISSION",
    });
    expect(
      evaluateAuthorization(superAdmin, {
        portal: "WORKER",
        requiredPermission: "worker:claim_projects",
      })
    ).toMatchObject({
      allowed: false,
      code: "FORBIDDEN_PERMISSION",
    });
  });

  it("blocks customer accounts from the consolidated Super Admin portal", async () => {
    const customer = buildAuthContext({ role: "CUSTOMER", aal: "aal2" });
    const decision = evaluateAuthorization(customer, {
      portal: "SUPER_ADMIN",
      requiredPermission: "products:manage",
    });

    expect(decision).toMatchObject({
      allowed: false,
      status: 403,
      code: "FORBIDDEN_PORTAL",
    });

    authState.currentContext = customer;
    const response = await productsPost(
      new Request("http://localhost:3000/api/portals/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: "legacy-admin-attempt",
          name: "Unauthorized",
          priceCents: 100,
        }),
      })
    );
    expect(response.status).toBe(403);
  });

  it("allows Worker portal access but blocks changes to another worker's task", async () => {
    const workerA = buildAuthContext({
      userId: "worker-A",
      role: "WORKER",
      aal: "aal2",
    });

    const workerDecision = evaluateAuthorization(workerA, {
      portal: "WORKER",
      requiredPermission: "worker:view_assigned_projects",
    });
    expect(workerDecision.allowed).toBe(true);

    authState.currentContext = workerA;
    const req = new Request("http://localhost:3000/api/portals/worker/projects", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify({
        projectId: "11111111-1111-4111-8111-111111111111",
        title: "Progress",
        body: "A status update from the worker.",
      }),
    });
    const res = await workerPatch(req);
    expect(res.status).toBe(404);
  });

  it("blocks Workers from modifying product pricing or assigning roles", async () => {
    authState.currentContext = buildAuthContext({
      role: "WORKER",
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

    const priceReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111111",
          name: "Unauthorized product rename",
          priceCents: 50000,
        }),
      }
    );
    expect((await productsPatch(priceReq)).status).toBe(403);

    const deleteReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111111",
        }),
      }
    );
    expect((await productsDelete(deleteReq)).status).toBe(403);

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

  it("validates product names, slugs, and non-empty updates on the server", async () => {
    vi.stubEnv("SUPER_ADMIN_EMAIL", "super.admin@example.com");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "mock-anon-key");
    authState.currentContext = buildAuthContext({
      role: "SUPER_ADMIN",
      email: "super.admin@example.com",
      aal: "aal2",
    });

    const invalidProductReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: "Invalid Product Slug",
          name: "New Product",
          priceCents: 10000,
        }),
      }
    );
    expect((await productsPost(invalidProductReq)).status).toBe(400);

    const negativePriceReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: "negative-priced-service",
          name: "Negative Priced Service",
          priceCents: -1,
        }),
      }
    );
    expect((await productsPost(negativePriceReq)).status).toBe(400);

    const freePriceReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111111",
          priceCents: 0,
        }),
      }
    );
    expect((await productsPatch(freePriceReq)).status).toBe(404);

    const emptyUpdateReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111111",
        }),
      }
    );
    expect((await productsPatch(emptyUpdateReq)).status).toBe(400);

    const invalidSlugReq = new Request(
      "http://localhost:3000/api/portals/admin/products",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "11111111-1111-4111-8111-111111111111",
          slug: "Invalid Product Slug",
        }),
      }
    );
    expect((await productsPatch(invalidSlugReq)).status).toBe(400);
    vi.unstubAllEnvs();
  });

  it("blocks ordinary Admin from Super Admin security & privilege changes", async () => {
    authState.currentContext = buildAuthContext({
      role: "CUSTOMER",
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

  it("allows an AAL2 Super Admin to invite Worker, Finance, and Super Admin without recent MFA step-up", async () => {
    vi.stubEnv("SUPER_ADMIN_EMAIL", "super.admin@example.com");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "mock-anon-key");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");

    authState.currentContext = buildAuthContext({
      role: "SUPER_ADMIN",
      email: "super.admin@example.com",
      mfaVerifiedAt: "2000-01-01T00:00:00.000Z",
    });
    vi.mocked(requireApiAuth).mockClear();
    invitationMocks.createStaffInvitation.mockResolvedValue({
      ok: true,
      invitationId: "11111111-1111-4111-8111-111111111111",
      inviteUrl: "https://example.test/invite",
      expiresAt: "2030-01-01T00:00:00.000Z",
      emailDelivered: true,
    });

    try {
      for (const assignedRole of ["WORKER", "FINANCE", "SUPER_ADMIN"] as const) {
        const request = new Request(
          "http://localhost:3000/api/admin/security",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Origin: "http://localhost:3000",
            },
            body: JSON.stringify({
              action: "invite_employee",
              email: `${assignedRole.toLowerCase()}@example.com`,
              fullName: `Test ${assignedRole}`,
              assignedRole,
            }),
          }
        );

        const response = await securityPost(request);

        expect(response.status).toBe(200);
        expect(requireApiAuth).toHaveBeenCalledTimes(1);
        expect(requireApiAuth).toHaveBeenCalledWith({
          portal: "SUPER_ADMIN",
          requiredPermission: "portal:security",
        });
        expect(invitationMocks.createStaffInvitation).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.objectContaining({ assignedRole })
        );
        vi.mocked(requireApiAuth).mockClear();
      }

      const revokeRequest = new Request(
        "http://localhost:3000/api/admin/security",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "http://localhost:3000",
          },
          body: JSON.stringify({
            action: "revoke_invitation",
            invitationId: "22222222-2222-4222-8222-222222222222",
          }),
        }
      );
      const revokeResponse = await securityPost(revokeRequest);
      expect(revokeResponse.status).toBe(403);
      expect(requireApiAuth).toHaveBeenCalledTimes(2);
      expect(requireApiAuth).toHaveBeenLastCalledWith({
        portal: "SUPER_ADMIN",
        requiredPermission: "portal:security",
        requireRecentMfa: true,
      });
    } finally {
      vi.unstubAllEnvs();
      authState.currentContext = buildAuthContext({ role: "CUSTOMER" });
      invitationMocks.createStaffInvitation.mockReset();
      vi.mocked(requireApiAuth).mockClear();
    }
  });
});
