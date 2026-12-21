import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireApiAuthMock,
  rpcMock,
  fromMock,
  isAllowedOriginMock,
  sendContactReplyEmailMock,
  queryBuilders,
} = vi.hoisted(() => ({
  requireApiAuthMock: vi.fn(),
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  isAllowedOriginMock: vi.fn(),
  sendContactReplyEmailMock: vi.fn(),
  queryBuilders: [] as Array<{
    table: string;
    eq: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  }>,
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: requireApiAuthMock,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  isAllowedOrigin: isAllowedOriginMock,
}));
vi.mock("@/lib/auth/email", () => ({
  sendContactReplyEmail: sendContactReplyEmailMock,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ from: fromMock, rpc: rpcMock }),
}));

import {
  GET as getAdminInquiries,
  PATCH as updateAdminInquiry,
  POST as replyAsAdmin,
} from "@/app/api/admin/inquiries/route";
import {
  GET as getWorkerInquiries,
  POST as replyAsWorker,
} from "@/app/api/portals/worker/inquiries/route";

const inquiry = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Alex Doe",
  email: "alex@example.com",
  subject: "Website project",
  message: "I would like to discuss a new company website.",
  status: "ASSIGNED",
  assigned_worker_id: "worker-id",
  created_at: "2026-03-01T10:00:00.000Z",
  updated_at: "2026-03-01T10:00:00.000Z",
};

function makeQueryBuilder(table: string) {
  const result = {
    public_contact_inquiries: { data: [inquiry], error: null },
    public_contact_inquiry_replies: { data: [], error: null },
    user_roles: { data: [], error: null },
    employee_profiles: { data: [], error: null },
    profiles: { data: [], error: null },
  }[table] ?? { data: [], error: null };
  const builder = {
    table,
    eq: vi.fn(() => builder),
    in: vi.fn(() => builder),
    select: vi.fn(() => builder),
    order: vi.fn(() => builder),
    limit: vi.fn(() => builder),
    update: vi.fn(() => builder),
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

describe("staff public inquiry portals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcMock.mockReset();
    queryBuilders.length = 0;
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "super-admin-id", role: "SUPER_ADMIN" },
    });
    rpcMock.mockResolvedValue({ data: [], error: null });
    fromMock.mockImplementation(makeQueryBuilder);
    isAllowedOriginMock.mockReturnValue(true);
    sendContactReplyEmailMock.mockResolvedValue(undefined);
  });

  it("limits the Worker inbox query to that Worker’s assigned inquiries", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "worker-id", role: "WORKER" },
    });
    const response = await getWorkerInquiries();
    const payload = (await response.json()) as { inquiries: Array<{ id: string }> };

    expect(response.status).toBe(200);
    expect(payload.inquiries).toHaveLength(1);
    expect(queryBuilders.find((builder) => builder.table === "public_contact_inquiries")?.eq)
      .toHaveBeenCalledWith("assigned_worker_id", "worker-id");
    expect(requireApiAuthMock).toHaveBeenCalledWith({
      portal: "WORKER",
      requiredPermission: "worker:view_assigned_projects",
    });
  });

  it("requires a recent MFA step-up before the Super Admin changes assignment or status", async () => {
    rpcMock.mockResolvedValueOnce({ data: [{ id: inquiry.id }], error: null });
    const response = await updateAdminInquiry(
      jsonRequest("https://studio.example/api/admin/inquiries", "PATCH", {
        inquiryId: inquiry.id,
        assignedWorkerId: "22222222-2222-4222-8222-222222222222",
        status: "ASSIGNED",
      })
    );

    expect(response.status).toBe(200);
    expect(requireApiAuthMock).toHaveBeenCalledWith(
      expect.objectContaining({ portal: "SUPER_ADMIN", requiredPermission: "portal:security", requireRecentMfa: true })
    );
    expect(rpcMock).toHaveBeenCalledWith("update_public_contact_inquiry", {
      p_actor_id: "super-admin-id",
      p_inquiry_id: inquiry.id,
      p_assigned_worker_id: "22222222-2222-4222-8222-222222222222",
      p_status: "ASSIGNED",
    });
  });

  it("returns inquiry data only through the Super Admin inbox", async () => {
    const response = await getAdminInquiries();
    const payload = (await response.json()) as { inquiries: Array<{ email: string }> };

    expect(response.status).toBe(200);
    expect(payload.inquiries[0]?.email).toBe("alex@example.com");
    expect(requireApiAuthMock).toHaveBeenCalledWith({
      portal: "SUPER_ADMIN",
      requiredPermission: "portal:security",
      requireRecentMfa: false,
    });
  });

  it("keeps a staff reply in the thread and records successful email delivery", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{
        reply_id: "22222222-2222-4222-8222-222222222222",
        recipient_name: "Alex Doe",
        recipient_email: "alex@example.com",
        inquiry_subject: "Website project",
        body: "We can help with that.",
      }],
      error: null,
    });
    const response = await replyAsAdmin(
      jsonRequest("https://studio.example/api/admin/inquiries", "POST", {
        inquiryId: inquiry.id,
        body: "We can help with that.",
      })
    );
    const payload = (await response.json()) as { emailDeliveryStatus: string };

    expect(response.status).toBe(201);
    expect(payload.emailDeliveryStatus).toBe("SENT");
    expect(rpcMock).toHaveBeenCalledWith("create_public_contact_inquiry_reply", {
      p_actor_id: "super-admin-id",
      p_inquiry_id: inquiry.id,
      p_body: "We can help with that.",
    });
    expect(sendContactReplyEmailMock).toHaveBeenCalledWith({
      name: "Alex Doe",
      email: "alex@example.com",
      subject: "Website project",
      message: "We can help with that.",
    });
  });

  it("does not allow a Worker to reply to an inquiry outside their assignment", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "another-worker", role: "WORKER" },
    });
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { code: "P0001", message: "assignment denied" },
    });
    const response = await replyAsWorker(
      jsonRequest("https://studio.example/api/portals/worker/inquiries", "POST", {
        inquiryId: inquiry.id,
        body: "I will look into this.",
      })
    );
    const payload = (await response.json()) as { code: string };

    expect(response.status).toBe(404);
    expect(payload.code).toBe("INQUIRY_UNAVAILABLE");
    expect(sendContactReplyEmailMock).not.toHaveBeenCalled();
  });

  it("keeps an assigned Worker’s reply when customer email delivery fails", async () => {
    requireApiAuthMock.mockResolvedValue({
      allowed: true,
      context: { userId: "worker-id", role: "WORKER" },
    });
    rpcMock.mockResolvedValueOnce({
      data: [{
        reply_id: "33333333-3333-4333-8333-333333333333",
        recipient_name: "Alex Doe",
        recipient_email: "alex@example.com",
        inquiry_subject: "Website project",
        body: "I will look into this.",
      }],
      error: null,
    });
    sendContactReplyEmailMock.mockRejectedValueOnce(new Error("provider unavailable"));
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await replyAsWorker(
        jsonRequest("https://studio.example/api/portals/worker/inquiries", "POST", {
          inquiryId: inquiry.id,
          body: "I will look into this.",
        })
      );
      const payload = (await response.json()) as { emailDeliveryStatus: string };

      expect(response.status).toBe(201);
      expect(payload.emailDeliveryStatus).toBe("FAILED");
      expect(queryBuilders.find((builder) => builder.table === "public_contact_inquiry_replies")?.update)
        .toHaveBeenCalledWith({
          email_delivery_status: "FAILED",
          email_error_code: "CONTACT_REPLY_EMAIL_FAILED",
        });
    } finally {
      logError.mockRestore();
    }
  });

  it("rejects cross-origin assignment requests before authentication", async () => {
    isAllowedOriginMock.mockReturnValue(false);
    const response = await updateAdminInquiry(
      jsonRequest("https://studio.example/api/admin/inquiries", "PATCH", {
        inquiryId: inquiry.id,
        assignedWorkerId: null,
        status: "NEW",
      })
    );

    expect(response.status).toBe(403);
    expect(requireApiAuthMock).not.toHaveBeenCalled();
    expect(rpcMock).not.toHaveBeenCalled();
  });
});
