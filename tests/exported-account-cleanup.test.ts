import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  remove: vi.fn(),
  deleteUser: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mocks.from,
    rpc: mocks.rpc,
    storage: { from: () => ({ remove: mocks.remove }) },
    auth: { admin: { deleteUser: mocks.deleteUser } },
  }),
}));

import { GET } from "@/app/api/cron/cleanup-exported-accounts/route";

const userId = "11111111-1111-4111-8111-111111111111";

function makeRequest(secret = "cron-secret") {
  return new NextRequest("https://app.example/api/cron/cleanup-exported-accounts", {
    headers: { authorization: `Bearer ${secret}` },
  });
}

describe("exported directory account cleanup", () => {
  const queueQuery = {
    select: vi.fn(),
    lte: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    eq: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = "cron-secret";
    queueQuery.select.mockReturnValue(queueQuery);
    queueQuery.lte.mockReturnValue(queueQuery);
    queueQuery.order.mockReturnValue(queueQuery);
    queueQuery.limit.mockResolvedValue({
      data: [{ user_id: userId, role: "CUSTOMER" }],
      error: null,
    });
    queueQuery.update.mockReturnValue(queueQuery);
    queueQuery.delete.mockReturnValue(queueQuery);
    queueQuery.eq.mockResolvedValue({ error: null });
    mocks.from.mockReturnValue(queueQuery);
    mocks.rpc.mockResolvedValue({
      data: {
        eligible: true,
        storage_objects: [{ bucket: "nexora-private-files", path: "orders/file.png" }],
      },
      error: null,
    });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.deleteUser.mockResolvedValue({ error: null });
  });

  it("authenticates the cron and completes file, database, and auth cleanup", async () => {
    const request = makeRequest();
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      deletedAccounts: 1,
      failedAccounts: 0,
    });
    expect(mocks.rpc).toHaveBeenCalledWith("purge_exported_account_data", {
      p_user_id: userId,
      p_role: "CUSTOMER",
    });
    expect(mocks.remove).toHaveBeenCalledWith(["orders/file.png"]);
    expect(mocks.deleteUser).toHaveBeenCalledWith(userId);
    expect(queueQuery.delete).toHaveBeenCalled();
  });

  it("does not touch records without the configured cron secret", async () => {
    const response = await GET(makeRequest("incorrect-secret"));

    expect(response.status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
