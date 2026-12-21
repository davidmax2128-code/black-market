import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireApiAuthMock,
  rpcMock,
  fromMock,
  isAllowedOriginMock,
  queryBuilders,
} = vi.hoisted(() => ({
  requireApiAuthMock: vi.fn(),
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  isAllowedOriginMock: vi.fn(),
  queryBuilders: [] as Array<{
    table: string;
    eq: ReturnType<typeof vi.fn>;
    range: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: requireApiAuthMock,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: isAllowedOriginMock,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ from: fromMock, rpc: rpcMock }),
}));

import {
  GET as getAdminSupportTickets,
  PATCH as assignSupportTicket,
} from "@/app/api/admin/support-tickets/route";
import {
  GET as getWorkerSupportTickets,
  POST as replyAsWorker,
} from "@/app/api/portals/worker/support-tickets/route";
import {
  GET as getCustomerSupportTickets,
  POST as replyAsCustomer,
} from "@/app/api/portals/customer/support/route";

function makeQueryBuilder(table: string) {
  const result = { data: [], error: null };
  const builder = {
    table,
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    select: vi.fn(() => builder),
    order: vi.fn(() => builder),
    range: vi.fn(() => builder),
    then: (resolve: (value: typeof result) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  };
  queryBuilders.push(builder);
  return builder;
}

function jsonRequest(url: string, method: string, body: unknown) {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json", Origin: "https://studio.example" },
    body: JSON.stringify(body),
  });
}

describe("customer support ticket workflow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryBuilders.length = 0;
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "worker-id", role: "WORKER" },
    });
    rpcMock.mockResolvedValue({ data: [], error: null });
    fromMock.mockImplementation(makeQueryBuilder);
    isAllowedOriginMock.mockReturnValue(true);
  });

  it("limits the Worker inbox to tickets assigned to that Worker", async () => {
    const response = await getWorkerSupportTickets();
    const payload = (await response.json()) as { tickets: unknown[] };

    expect(response.status).toBe(200);
    expect(payload.tickets).toEqual([]);
    expect(queryBuilders.find((builder) => builder.table === "support_tickets")?.eq)
      .toHaveBeenCalledWith("assigned_worker_id", "worker-id");
    expect(requireApiAuthMock).toHaveBeenCalledWith({
      portal: "WORKER",
      requiredPermission: "worker:view_assigned_projects",
    });
  });

  it("limits the customer ticket list to the signed-in customer", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
    const response = await getCustomerSupportTickets(
      new Request("https://studio.example/api/portals/customer/support")
    );
    const payload = (await response.json()) as { tickets: unknown[] };

    expect(response.status).toBe(200);
    expect(payload.tickets).toEqual([]);
    expect(queryBuilders.find((builder) => builder.table === "support_tickets")?.eq)
      .toHaveBeenCalledWith("customer_id", "customer-id");
    expect(queryBuilders.find((builder) => builder.table === "support_tickets")?.range)
      .toHaveBeenCalledWith(0, 20);
    expect(requireApiAuthMock).toHaveBeenCalledWith({
      portal: "CUSTOMER",
      requiredPermission: "customer:tickets",
    });
  });

  it("uses the requested offset for older customer tickets", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
    const response = await getCustomerSupportTickets(
      new Request("https://studio.example/api/portals/customer/support?offset=20")
    );

    expect(response.status).toBe(200);
    expect(queryBuilders.find((builder) => builder.table === "support_tickets")?.range)
      .toHaveBeenCalledWith(20, 40);
  });

  it("rejects invalid customer ticket offsets", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
    const response = await getCustomerSupportTickets(
      new Request("https://studio.example/api/portals/customer/support?offset=-1")
    );

    expect(response.status).toBe(400);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("does not reveal a ticket reply target outside the Worker assignment", async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "assignment denied" },
    });
    const response = await replyAsWorker(
      jsonRequest("https://studio.example/api/portals/worker/support-tickets", "POST", {
        ticketId: "11111111-1111-4111-8111-111111111111",
        body: "I will look into this.",
      })
    );
    const payload = (await response.json()) as { code: string };

    expect(response.status).toBe(404);
    expect(payload.code).toBe("SUPPORT_TICKET_UNAVAILABLE");
    expect(rpcMock).toHaveBeenCalledWith("create_support_ticket_reply", {
      p_actor_id: "worker-id",
      p_ticket_id: "11111111-1111-4111-8111-111111111111",
      p_body: "I will look into this.",
    });
  });

  it("requires recent MFA before an administrator assigns a ticket", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "super-admin-id", role: "SUPER_ADMIN" },
    });
    rpcMock.mockResolvedValueOnce({ data: [{ id: "ticket-id" }], error: null });
    const response = await assignSupportTicket(
      jsonRequest("https://studio.example/api/admin/support-tickets", "PATCH", {
        ticketId: "11111111-1111-4111-8111-111111111111",
        assignedWorkerId: "22222222-2222-4222-8222-222222222222",
        status: "IN_PROGRESS",
      })
    );

    expect(response.status).toBe(200);
    expect(requireApiAuthMock).toHaveBeenCalledWith(
      expect.objectContaining({
        portal: "SUPER_ADMIN",
        requiredPermission: "enquiries:manage",
        requireRecentMfa: true,
      })
    );
    expect(rpcMock).toHaveBeenCalledWith("update_support_ticket_assignment", {
      p_actor_id: "super-admin-id",
      p_ticket_id: "11111111-1111-4111-8111-111111111111",
      p_assigned_worker_id: "22222222-2222-4222-8222-222222222222",
      p_status: "IN_PROGRESS",
    });
  });

  it("rejects cross-origin customer replies before authentication", async () => {
    isAllowedOriginMock.mockReturnValue(false);
    const response = await replyAsCustomer(
      jsonRequest("https://studio.example/api/portals/customer/support", "POST", {
        ticketId: "11111111-1111-4111-8111-111111111111",
        body: "Following up on this ticket.",
      })
    );

    expect(response.status).toBe(403);
    expect(requireApiAuthMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });

  it("requires the admin support endpoint to use the assigned-ticket authorization", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: false,
      status: 403,
      code: "PERMISSION_DENIED",
      message: "Forbidden",
    });
    const response = await getAdminSupportTickets();

    expect(response.status).toBe(403);
    expect(requireApiAuthMock).toHaveBeenCalledWith({
      portal: "SUPER_ADMIN",
      requiredPermission: "enquiries:manage",
      requireRecentMfa: false,
    });
    expect(fromMock).not.toHaveBeenCalled();
  });
});
