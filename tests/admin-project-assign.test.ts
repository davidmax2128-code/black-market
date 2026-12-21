import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  requireApiAuth: vi.fn(),
  isAllowedOrigin: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: mocks.isAllowedOrigin,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc, from: mocks.from }),
}));

import { GET, POST } from "@/app/api/admin/projects/assign/route";

const orderId = "22222222-2222-4222-8222-222222222222";
const workerId = "33333333-3333-4333-8333-333333333333";

function makeRequest(body: unknown, origin = "https://app.example") {
  return new Request("https://app.example/api/admin/projects/assign", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify(body),
  });
}

describe("Super Admin verified work assignment", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockReset();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "super-admin-id", role: "SUPER_ADMIN" },
    });
    mocks.rpc.mockResolvedValue({ data: "project-id", error: null });
  });

  it("returns only active Worker accounts for the assignment selector", async () => {
    const records: Record<string, Array<Record<string, unknown>>> = {
      user_roles: [
        { user_id: "active-worker", role: "WORKER" },
        { user_id: "inactive-worker", role: "WORKER" },
      ],
      profiles: [
        { id: "active-worker", full_name: "Worker One", account_status: "ACTIVE" },
        { id: "inactive-worker", full_name: "Worker Two", account_status: "ACTIVE" },
      ],
      employee_profiles: [
        {
          user_id: "active-worker",
          employee_code: "W001",
          employment_status: "ACTIVE",
        },
        {
          user_id: "inactive-worker",
          employee_code: "W002",
          employment_status: "INACTIVE",
        },
      ],
    };
    mocks.from.mockImplementation((table: string) => {
      const filters: Array<
        | { kind: "eq"; column: string; value: unknown }
        | { kind: "in"; column: string; value: unknown[] }
      > = [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          filters.push({ kind: "eq", column, value });
          return query;
        },
        in: (column: string, value: unknown[]) => {
          filters.push({ kind: "in", column, value });
          return query;
        },
        limit: () => query,
        then: (
          resolve: (value: { data: Array<Record<string, unknown>>; error: null }) => unknown,
          reject: (error: unknown) => unknown
        ) =>
          Promise.resolve({
            data: (records[table] ?? []).filter((row) =>
              filters.every((filter) =>
                filter.kind === "eq"
                  ? row[filter.column] === filter.value
                  : filter.value.includes(row[filter.column])
              )
            ),
            error: null,
          }).then(resolve, reject),
      };
      return query;
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      workers: [
        {
          id: "active-worker",
          full_name: "Worker One",
          employee_code: "W001",
        },
      ],
    });
  });

  it("assigns verified work to the selected Worker without making the admin the assignee", async () => {
    const response = await POST(makeRequest({ orderId, workerId }));

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ projectId: "project-id" });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "SUPER_ADMIN",
      requiredPermission: "projects:assign",
    });
    expect(mocks.rpc).toHaveBeenCalledWith("assign_paid_development_project", {
      p_order_id: orderId,
      p_worker_id: workerId,
      p_actor_id: "super-admin-id",
      p_priority: "NORMAL",
      p_deadline: null,
      p_admin_instructions: "",
    });
  });

  it("does not allow a Worker to use the Super Admin assignment endpoint", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: true,
      context: { userId: workerId, role: "WORKER" },
    });

    const response = await POST(makeRequest({ orderId, workerId }));

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
