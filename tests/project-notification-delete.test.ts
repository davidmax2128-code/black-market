import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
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
  createSupabaseAdminClient: () => ({ from: mocks.from }),
}));

import { DELETE as deleteCustomerNotification } from "@/app/api/portals/customer/notifications/route";
import { DELETE as deleteWorkerNotification } from "@/app/api/portals/worker/notifications/route";

const notificationId = "11111111-1111-4111-8111-111111111111";

function makeRequest() {
  return new Request("https://app.example/api/portals/notifications", {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://app.example",
    },
    body: JSON.stringify({ notificationId }),
  });
}

describe("project notification deletion", () => {
  const query = {
    delete: vi.fn(),
    eq: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    query.delete.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    mocks.from.mockReturnValue(query);
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "recipient-id", role: "CUSTOMER" },
    });
  });

  it("deletes only the authenticated customer's notification", async () => {
    const response = await deleteCustomerNotification(makeRequest());

    expect(response.status).toBe(200);
    expect(mocks.from).toHaveBeenCalledWith("project_notifications");
    expect(query.eq).toHaveBeenNthCalledWith(1, "id", notificationId);
    expect(query.eq).toHaveBeenNthCalledWith(2, "recipient_id", "recipient-id");
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "CUSTOMER",
      requiredPermission: "customer:orders",
    });
  });

  it("deletes only the authenticated worker's notification", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: true,
      context: { userId: "worker-id", role: "WORKER" },
    });
    const response = await deleteWorkerNotification(makeRequest());

    expect(response.status).toBe(200);
    expect(query.eq).toHaveBeenNthCalledWith(2, "recipient_id", "worker-id");
    expect(mocks.requireApiAuth).toHaveBeenCalledWith({
      portal: "WORKER",
      requiredPermission: "worker:view_assigned_projects",
    });
  });
});
