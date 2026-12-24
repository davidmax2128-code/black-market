import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const messageSchema = z.object({
  projectId: z.string().uuid(),
  body: z.string().trim().min(2).max(4000),
  clientMessageId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:orders",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const search = new URL(request.url).searchParams;
  const projectId = search.get("projectId");
  const before = search.get("before");
  if (projectId && !z.string().uuid().safeParse(projectId).success) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }
  if (before && !z.string().datetime().safeParse(before).success) {
    return NextResponse.json({ error: "Invalid message cursor." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const projectQuery = supabase
    .from("worker_projects")
    .select("id, order_id, title, service_name, status, customer_visible_status, customer_visible_progress, deadline, assigned_worker_id, updated_at")
    .eq("customer_id", decision.context.userId)
    .not("assigned_worker_id", "is", null)
    .is("archived_at", null)
    .order("updated_at", { ascending: false });
  const { data: projects, error: projectsError } = projectId
    ? await projectQuery.eq("id", projectId)
    : await projectQuery;
  if (projectsError) {
    return apiErrorResponse(projectsError, "api/portals/customer/messages", 500);
  }
  if (projectId && !projects?.length) {
    return NextResponse.json({ error: "Project conversation not found." }, { status: 404 });
  }

  const workerIds = [...new Set((projects ?? []).flatMap((project) =>
    project.assigned_worker_id ? [project.assigned_worker_id] : []
  ))];
  const { data: workers, error: workersError } = workerIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", workerIds)
    : { data: [], error: null };
  if (workersError) {
    return apiErrorResponse(workersError, "api/portals/customer/messages", 500);
  }
  const workerNames = new Map((workers ?? []).map((worker) => [worker.id, worker.full_name]));
  const projectRows = (projects ?? []).map((project) => ({
    ...project,
    worker_name: project.assigned_worker_id
      ? workerNames.get(project.assigned_worker_id) ?? "Black Market project team"
      : null,
  }));
  if (!projectId || !projectRows.length) {
    return NextResponse.json({ projects: projectRows, messages: [] });
  }

  let messagesQuery = supabase
    .from("project_messages")
    .select("id, project_id, sender_id, message_type, body, created_at, visibility")
    .eq("project_id", projectRows[0].id)
    .eq("message_type", "CUSTOMER")
    .order("created_at", { ascending: false })
    .limit(51);
  if (before) messagesQuery = messagesQuery.lt("created_at", before);
  const { data: messages, error: messagesError } = await messagesQuery;
  if (messagesError) {
    return apiErrorResponse(messagesError, "api/portals/customer/messages", 500);
  }
  const senderIds = [...new Set((messages ?? []).map((message) => message.sender_id))];
  const pageMessages = (messages ?? []).slice(0, 50);
  const { data: senders, error: sendersError } = senderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", senderIds)
    : { data: [], error: null };
  if (sendersError) {
    return apiErrorResponse(sendersError, "api/portals/customer/messages", 500);
  }
  const senderNames = new Map((senders ?? []).map((sender) => [sender.id, sender.full_name]));
  return NextResponse.json({
    projects: projectRows,
    messages: pageMessages.reverse().map((message) => ({
      ...message,
      sender: {
        id: message.sender_id,
        full_name: senderNames.get(message.sender_id) ?? "Project team",
      },
    })),
    hasMore: (messages?.length ?? 0) > 50,
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:orders",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  const body = await request.json().catch(() => null);
  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid message." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, title, assigned_worker_id")
    .eq("id", parsed.data.projectId)
    .eq("customer_id", decision.context.userId)
    .not("assigned_worker_id", "is", null)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/customer/messages", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Project conversation not found." }, { status: 404 });
  }

  const [workerResult, employeeResult, workerRoleResult] = project.assigned_worker_id
    ? await Promise.all([
        supabase
          .from("profiles")
          .select("account_status")
          .eq("id", project.assigned_worker_id)
          .maybeSingle(),
        supabase
          .from("employee_profiles")
          .select("employment_status")
          .eq("user_id", project.assigned_worker_id)
          .maybeSingle(),
        supabase
          .from("user_roles")
          .select("user_id")
          .eq("user_id", project.assigned_worker_id)
          .eq("role", "WORKER")
          .maybeSingle(),
      ])
    : [
        { data: null, error: null },
        { data: null, error: null },
        { data: null, error: null },
      ];
  if (workerResult.error || employeeResult.error || workerRoleResult.error) {
    return NextResponse.json(
      {
        error:
          workerResult.error?.message ??
          employeeResult.error?.message ??
          workerRoleResult.error?.message,
      },
      { status: 500 }
    );
  }
  if (
    workerResult.data?.account_status !== "ACTIVE" ||
    employeeResult.data?.employment_status !== "ACTIVE" ||
    !workerRoleResult.data
  ) {
    return NextResponse.json(
      { error: "Messaging is temporarily unavailable while the project team is updated." },
      { status: 409 }
    );
  }

  const { data: rateAllowed, error: rateError } = await supabase.rpc(
    "consume_project_message_rate_limit",
    { p_user_id: decision.context.userId, p_project_id: project.id }
  );
  if (rateError) {
    return apiErrorResponse(rateError, "api/portals/customer/messages", 500);
  }
  if (!rateAllowed) {
    return NextResponse.json(
      { error: "Message limit reached. Try again in a minute." },
      { status: 429 }
    );
  }

  const messageInsert = {
    project_id: project.id,
    sender_id: decision.context.userId,
    message_type: "CUSTOMER",
    body: parsed.data.body,
    client_message_id: parsed.data.clientMessageId ?? null,
  };
  const { data: message, error: messageError } = parsed.data.clientMessageId
    ? await supabase
        .from("project_messages")
        .upsert(messageInsert, {
          onConflict: "sender_id,client_message_id",
          ignoreDuplicates: true,
        })
        .select("id, project_id, sender_id, message_type, body, created_at")
        .maybeSingle()
    : await supabase
        .from("project_messages")
        .insert(messageInsert)
        .select("id, project_id, sender_id, message_type, body, created_at")
        .single();
  if (messageError) {
    return apiErrorResponse(messageError, "api/portals/customer/messages", 500);
  }
  let savedMessage = message;
  if (!savedMessage && parsed.data.clientMessageId) {
    const { data, error } = await supabase
      .from("project_messages")
      .select("id, project_id, sender_id, message_type, body, created_at")
      .eq("sender_id", decision.context.userId)
      .eq("project_id", project.id)
      .eq("client_message_id", parsed.data.clientMessageId)
      .single();
    if (error) {
      return apiErrorResponse(error, "api/portals/customer/messages", 500);
    }
    savedMessage = data;
  }
  if (!savedMessage) {
    return NextResponse.json({ error: "Could not retrieve the saved message." }, { status: 500 });
  }

  const { data: admins, error: adminsError } = await supabase
    .from("user_roles")
    .select("user_id")
    .in("role", ["SUPER_ADMIN"]);
  if (adminsError) {
    return apiErrorResponse(adminsError, "api/portals/customer/messages", 500);
  }
  const recipients = [...new Set([
    ...(project.assigned_worker_id ? [project.assigned_worker_id] : []),
    ...(admins ?? []).map((admin) => admin.user_id),
  ])];
  if (recipients.length) {
    const { error: notificationError } = await supabase
      .from("project_notifications")
      .upsert(
        recipients.map((recipientId) => ({
          recipient_id: recipientId,
          project_id: project.id,
          event_key: `CUSTOMER_MESSAGE:${savedMessage.id}:${recipientId}`,
          title: "New customer message",
          body: project.title,
        })),
        { onConflict: "recipient_id,event_key", ignoreDuplicates: true }
      );
    if (notificationError) {
      return apiErrorResponse(notificationError, "api/portals/customer/messages", 500);
    }
  }
  return NextResponse.json({ message: savedMessage }, { status: 201 });
}
