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

import { POST } from "@/app/api/portals/worker/projects/claim/route";

const orderId = "22222222-2222-4222-8222-222222222222";

function makeRequest(body: unknown, origin = "https://app.example") {
  return new Request("https://app.example/api/portals/worker/projects/claim", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify(body),
  });
}

describe("worker project claims", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "worker-id", role: "WORKER" },
    });
    mocks.rpc.mockResolvedValue({ data: "project-id", error: null });
  });

  it("claims a verified order for the authenticated worker", async () => {
    const response = await POST(makeRequest({ orderId }));

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ projectId: "project-id" });
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "WORKER",
      requiredPermission: "worker:claim_projects",
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "claim_verified_development_project",
      { p_order_id: orderId, p_worker_id: "worker-id" }
    );
  });

  it("denies claims when the caller lacks Worker claim permission", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: false,
      status: 403,
      code: "FORBIDDEN_PERMISSION",
      message: "Missing required permission: worker:claim_projects.",
    });

    const response = await POST(makeRequest({ orderId }));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({
      code: "WORKER_REQUIRED",
      error: "Only an active Worker account can claim this work.",
    });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("reports a claim race without returning a successful assignment", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { message: "Project has already been claimed." },
    });

    const response = await POST(makeRequest({ orderId }));

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "PROJECT_UNAVAILABLE",
    });
  });
});
