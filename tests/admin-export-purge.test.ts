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

import { POST } from "@/app/api/admin/exports/route";

const userId = "11111111-1111-4111-8111-111111111111";

function makeRequest(body: unknown, origin = "https://app.example") {
  return new Request("https://app.example/api/admin/exports", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify(body),
  });
}

describe("Super Admin directory export deletion scheduling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "super-admin-id", role: "SUPER_ADMIN" },
    });
    mocks.rpc.mockResolvedValue({ data: 1, error: null });
  });

  it("schedules every exported directory account for delayed deletion", async () => {
    const response = await POST(makeRequest({ role: "CUSTOMER", userIds: [userId] }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      scheduledCount: 1,
      deleteWithinHours: 72,
    });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "SUPER_ADMIN",
      requiredPermission: "portal:security",
      requireRecentMfa: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("schedule_exported_account_purge", {
      p_actor_id: "super-admin-id",
      p_role: "CUSTOMER",
      p_user_ids: [userId],
    });
  });

  it("rejects malformed or partial exports without reporting success", async () => {
    const malformed = await POST(makeRequest({ role: "CUSTOMER", userIds: ["not-a-uuid"] }));
    expect(malformed.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.rpc.mockResolvedValueOnce({ data: 0, error: null });
    const partial = await POST(makeRequest({ role: "WORKER", userIds: [userId] }));
    expect(partial.status).toBe(409);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("requires recent Super Admin MFA and a same-origin request", async () => {
    mocks.isAllowedOrigin.mockReturnValueOnce(false);
    const crossOrigin = await POST(makeRequest({ role: "CUSTOMER", userIds: [userId] }));
    expect(crossOrigin.status).toBe(403);

    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: false,
      status: 403,
      code: "MFA_REQUIRED",
      message: "Recent MFA required.",
    });
    const unauthenticated = await POST(makeRequest({ role: "CUSTOMER", userIds: [userId] }));

    expect(unauthenticated.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
