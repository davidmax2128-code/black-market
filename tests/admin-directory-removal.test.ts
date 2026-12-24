import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  requireApiAuth: vi.fn(),
  isAllowedOrigin: vi.fn(),
  getClientMetadata: vi.fn(),
  revokeAllUserSessions: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: mocks.isAllowedOrigin,
  getClientMetadata: mocks.getClientMetadata,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));
vi.mock("@/lib/auth/session", () => ({
  revokeAllUserSessions: mocks.revokeAllUserSessions,
}));

import { DELETE as deleteCustomer } from "@/app/api/admin/customers/route";
import { DELETE as deleteWorker } from "@/app/api/admin/workers/route";

const targetUserId = "11111111-1111-4111-8111-111111111111";
const actorUserId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function makeRequest(targetId = targetUserId) {
  return new Request("https://app.example/api/admin/directory", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://app.example",
      "User-Agent": "test-agent",
    },
    body: JSON.stringify({ targetUserId: targetId }),
  });
}

describe("Super Admin directory removal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.getClientMetadata.mockReturnValue({
      ipAddress: "192.0.2.1",
      userAgent: "test-agent",
    });
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: actorUserId, role: "SUPER_ADMIN" },
    });
    mocks.rpc.mockResolvedValue({ error: null });
  });

  it("removes customer access with recent MFA and audit metadata", async () => {
    const response = await deleteCustomer(makeRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, removedCount: 1 });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "SUPER_ADMIN",
      requiredPermission: "portal:security",
      requireRecentMfa: true,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("remove_directory_account_access", {
      p_actor_id: actorUserId,
      p_target_user_id: targetUserId,
      p_expected_role: "CUSTOMER",
      p_ip_address: "192.0.2.1",
      p_user_agent: "test-agent",
    });
    expect(mocks.revokeAllUserSessions).toHaveBeenCalledWith(
      { rpc: mocks.rpc },
      {
        userId: targetUserId,
        actorId: actorUserId,
        reason: "SUPER_ADMIN_DIRECTORY_ACCOUNT_REMOVAL",
      }
    );
  });

  it("uses the worker role when removing a worker", async () => {
    const response = await deleteWorker(makeRequest());

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "remove_directory_account_access",
      expect.objectContaining({ p_expected_role: "WORKER" })
    );
  });

  it("removes multiple directory accounts in bulk", async () => {
    const secondUserId = "22222222-2222-4222-8222-222222222222";
    const response = await deleteCustomer(
      new Request("https://app.example/api/admin/directory", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://app.example",
          "User-Agent": "test-agent",
        },
        body: JSON.stringify({ targetUserIds: [targetUserId, secondUserId] }),
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, removedCount: 2 });
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("rejects self-removal and failed MFA before changing access", async () => {
    const selfRemoval = await deleteCustomer(makeRequest(actorUserId));
    expect(selfRemoval.status).toBe(400);

    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: false,
      status: 403,
      message: "Recent MFA required.",
      code: "MFA_REQUIRED",
    });
    const mfaRejected = await deleteWorker(makeRequest());

    expect(mfaRejected.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
