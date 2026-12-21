import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  requireApiAuth: vi.fn(),
  isFilter: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.from }),
}));

import { GET } from "@/app/api/portals/customer/projects/route";

const projectId = "11111111-1111-4111-8111-111111111111";

describe("customer project list", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
    mocks.from.mockImplementation((table: string) => {
      const builder = {
        select: vi.fn(() => builder),
        eq: vi.fn(() => builder),
        is: (column: string, value: unknown) => {
          mocks.isFilter(column, value);
          return builder;
        },
        order: vi.fn(() => builder),
        in: vi.fn(() => builder),
        then: (
          resolve: (value: { data: unknown[]; error: null }) => unknown,
          reject: (reason: unknown) => unknown
        ) =>
          Promise.resolve({
            data:
              table === "worker_projects"
                ? [
                    {
                      id: projectId,
                      title: "Website",
                      customer_visible_progress: 25,
                      customer_visible_status: "IN_PROGRESS",
                    },
                  ]
                : [],
            error: null,
          }).then(resolve, reject),
      };
      return builder;
    });
  });

  it("fetches project detail collections in batches and scopes a requested project", async () => {
    const response = await GET(
      new Request(
        `https://studio.example/api/portals/customer/projects?projectId=${projectId}`
      )
    );
    const payload = (await response.json()) as {
      projects: Array<{ id: string; updates: unknown[]; milestones: unknown[] }>;
    };

    expect(response.status).toBe(200);
    expect(payload.projects).toHaveLength(1);
    expect(payload.projects[0]).toMatchObject({
      id: projectId,
      updates: [],
      milestones: [],
      deliverables: [],
      messages: [],
      completion: null,
    });
    expect(mocks.isFilter).toHaveBeenCalledWith("archived_at", null);
    expect(mocks.from).toHaveBeenCalledTimes(6);
  });

  it("rejects malformed project IDs before querying Supabase", async () => {
    const response = await GET(
      new Request(
        "https://studio.example/api/portals/customer/projects?projectId=not-a-uuid"
      )
    );

    expect(response.status).toBe(400);
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
