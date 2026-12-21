import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { sendContactReplyEmail } from "@/lib/auth/email";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const updateSchema = z.object({
  inquiryId: z.string().uuid(),
  assignedWorkerId: z.string().uuid().nullable(),
  status: z.enum(["NEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED"]),
});

const replySchema = z.object({
  inquiryId: z.string().uuid(),
  body: z.string().trim().min(2).max(4000),
});

const INQUIRY_FIELDS =
  "id, name, email, subject, message, status, assigned_worker_id, created_at, updated_at";

async function authorizeSuperAdmin(requireRecentMfa = false) {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "portal:security",
    requireRecentMfa,
  });
  if (!decision.allowed) return decision;
  if (decision.context.role !== "SUPER_ADMIN") {
    return {
      allowed: false as const,
      status: 403 as const,
      code: "FORBIDDEN_PORTAL" as const,
      message: "Super Admin access is required.",
    };
  }
  return decision;
}

export async function GET() {
  const decision = await authorizeSuperAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: inquiries, error: inquiriesError } = await supabase
    .from("public_contact_inquiries")
    .select(INQUIRY_FIELDS)
    .order("updated_at", { ascending: false })
    .limit(100);
  if (inquiriesError) {
    return apiErrorResponse(inquiriesError, "api/admin/inquiries/list", 500, "INQUIRY_LIST_FAILED");
  }

  const [workerRoles, activeEmployees] = await Promise.all([
    supabase.from("user_roles").select("user_id").eq("role", "WORKER"),
    supabase.from("employee_profiles").select("user_id").eq("employment_status", "ACTIVE"),
  ]);
  if (workerRoles.error || activeEmployees.error) {
    return apiErrorResponse(
      workerRoles.error ?? activeEmployees.error,
      "api/admin/inquiries/workers",
      500,
      "INQUIRY_WORKERS_FAILED"
    );
  }
  const activeWorkerIds = new Set((activeEmployees.data ?? []).map((employee) => employee.user_id));
  const workerIds = (workerRoles.data ?? [])
    .map((worker) => worker.user_id)
    .filter((userId) => activeWorkerIds.has(userId));
  const { data: workers, error: workersError } = workerIds.length
    ? await supabase
        .from("profiles")
        .select("id, full_name, email")
        .in("id", workerIds)
        .eq("account_status", "ACTIVE")
        .order("full_name")
    : { data: [], error: null };
  if (workersError) {
    return apiErrorResponse(workersError, "api/admin/inquiries/workers", 500, "INQUIRY_WORKERS_FAILED");
  }

  const inquiryIds = (inquiries ?? []).map((inquiry) => inquiry.id);
  const { data: replies, error: repliesError } = inquiryIds.length
    ? await supabase
        .from("public_contact_inquiry_replies")
        .select("id, inquiry_id, sender_id, body, email_delivery_status, created_at")
        .in("inquiry_id", inquiryIds)
        .order("created_at", { ascending: true })
        .limit(1000)
    : { data: [], error: null };
  if (repliesError) {
    return apiErrorResponse(repliesError, "api/admin/inquiries/replies", 500, "INQUIRY_REPLIES_FAILED");
  }

  const senderIds = [...new Set((replies ?? []).map((reply) => reply.sender_id).filter(Boolean))];
  const { data: senders, error: sendersError } = senderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", senderIds)
    : { data: [], error: null };
  if (sendersError) {
    return apiErrorResponse(sendersError, "api/admin/inquiries/senders", 500, "INQUIRY_SENDERS_FAILED");
  }
  const senderNames = new Map((senders ?? []).map((sender) => [sender.id, sender.full_name]));
  const repliesByInquiry = new Map<string, Array<Record<string, unknown>>>();
  for (const reply of replies ?? []) {
    const thread = repliesByInquiry.get(reply.inquiry_id) ?? [];
    thread.push({
      ...reply,
      sender_name: reply.sender_id ? senderNames.get(reply.sender_id) ?? "Staff member" : "Staff member",
    });
    repliesByInquiry.set(reply.inquiry_id, thread);
  }

  return NextResponse.json(
    {
      inquiries: (inquiries ?? []).map((inquiry) => ({
        ...inquiry,
        replies: repliesByInquiry.get(inquiry.id) ?? [],
      })),
      workers: workers ?? [],
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected.", code: "ORIGIN_REJECTED" },
      { status: 403 }
    );
  }
  const decision = await authorizeSuperAdmin(true);
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid inquiry assignment or status.", code: "INVALID_INPUT" },
      { status: 400 }
    );
  }

  const { data, error } = await createSupabaseAdminClient().rpc(
    "update_public_contact_inquiry",
    {
      p_actor_id: decision.context.userId,
      p_inquiry_id: parsed.data.inquiryId,
      p_assigned_worker_id: parsed.data.assignedWorkerId,
      p_status: parsed.data.status,
    }
  );
  if (error) {
    if (error.code === "P0001") {
      return NextResponse.json(
        { error: "The inquiry or selected Worker is unavailable.", code: "INQUIRY_UPDATE_CONFLICT" },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/admin/inquiries/update", 500, "INQUIRY_UPDATE_FAILED");
  }
  return NextResponse.json({ inquiry: Array.isArray(data) ? data[0] : data });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected.", code: "ORIGIN_REJECTED" },
      { status: 403 }
    );
  }
  const decision = await authorizeSuperAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Reply must be between 2 and 4000 characters.", code: "INVALID_INPUT" },
      { status: 400 }
    );
  }
  return saveReply(
    decision.context.userId,
    parsed.data.inquiryId,
    parsed.data.body,
    "api/admin/inquiries"
  );
}

async function saveReply(
  userId: string,
  inquiryId: string,
  body: string,
  context: string
) {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("create_public_contact_inquiry_reply", {
    p_actor_id: userId,
    p_inquiry_id: inquiryId,
    p_body: body,
  });
  if (error) {
    if (error.code === "P0001" || error.code === "P0002") {
      return NextResponse.json(
        { error: "This inquiry is no longer available.", code: "INQUIRY_UNAVAILABLE" },
        { status: 404 }
      );
    }
    return apiErrorResponse(error, `${context}/reply`, 500, "INQUIRY_REPLY_SAVE_FAILED");
  }
  const reply = Array.isArray(data) ? data[0] : data;
  if (!reply || typeof reply.reply_id !== "string") {
    return apiErrorResponse(
      new Error("The saved inquiry reply could not be retrieved."),
      `${context}/reply`,
      500,
      "INQUIRY_REPLY_SAVE_FAILED"
    );
  }

  let emailDeliveryStatus: "SENT" | "FAILED" | "UNKNOWN" = "SENT";
  try {
    await sendContactReplyEmail({
      name: reply.recipient_name,
      email: reply.recipient_email,
      subject: reply.inquiry_subject,
      message: reply.body,
    });
  } catch (emailError) {
    emailDeliveryStatus = "FAILED";
    console.error(`[${context}/reply] Portal reply saved; customer email delivery failed.`, emailError);
  }

  const { error: updateError } = await supabase
    .from("public_contact_inquiry_replies")
    .update({
      email_delivery_status: emailDeliveryStatus,
      email_error_code: emailDeliveryStatus === "FAILED" ? "CONTACT_REPLY_EMAIL_FAILED" : null,
    })
    .eq("id", reply.reply_id);
  if (updateError) {
    emailDeliveryStatus = "UNKNOWN";
    console.error(`[${context}/reply] Could not persist customer email delivery status.`, updateError);
  }

  return NextResponse.json(
    { success: true, replyId: reply.reply_id, emailDeliveryStatus },
    { status: 201 }
  );
}
