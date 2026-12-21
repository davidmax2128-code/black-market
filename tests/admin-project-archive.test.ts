import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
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
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));

import { PATCH } from "@/app/api/admin/projects/archive/route";

const projectId = "11111111-1111-4111-8111-111111111111";

function makeRequest(body: unknown, origin = "https://app.example") {
  return new Request("https://app.example/api/admin/projects/archive", {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify(body),
  });
}

describe("Super Admin project archive", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "super-admin-id", role: "SUPER_ADMIN" },
    });
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("archives a project through the atomic database workflow", async () => {
    const response = await PATCH(makeRequest({ projectId, archived: true }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, archived: true });
    expect(mocks.rpc).toHaveBeenCalledWith("set_worker_project_archived", {
      p_project_id: projectId,
      p_actor_id: "super-admin-id",
      p_archived: true,
    });
  });

  it("restores an archived project through the same database workflow", async () => {
    const response = await PATCH(makeRequest({ projectId, archived: false }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, archived: false });
    expect(mocks.rpc).toHaveBeenCalledWith("set_worker_project_archived", {
      p_project_id: projectId,
      p_actor_id: "super-admin-id",
      p_archived: false,
    });
  });

  it("rejects malformed requests before changing the project", async () => {
    const response = await PATCH(makeRequest({ projectId: "not-a-uuid", archived: true }));

    expect(response.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("does not allow non-Super Admins to archive projects", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: true,
      context: { userId: "admin-id", role: "ADMIN" },
    });

    const response = await PATCH(makeRequest({ projectId, archived: true }));

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
