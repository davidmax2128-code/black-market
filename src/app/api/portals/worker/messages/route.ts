import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const messageSchema = z.object({
  projectId: z.string().uuid(),
  body: z.string().trim().min(2).max(4000),
  messageType: z.enum(["CUSTOMER", "ADMIN_WORKER"]).default("ADMIN_WORKER"),
  clientMessageId: z.string().uuid().optional(),
});

export async function GET(request: Request) {
  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "worker:view_assigned_projects",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  const search = new URL(request.url).searchParams;
  const projectId = search.get("projectId");
  if (projectId && !z.string().uuid().safeParse(projectId).success) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }
  const before = search.get("before");
  if (before && !z.string().datetime().safeParse(before).success) {
    return NextResponse.json({ error: "Invalid message cursor." }, { status: 400 });
  }
  const supabase = createSupabaseAdminClient();
  const { data: projects, error: projectsError } = await supabase
    .from("worker_projects")
    .select("id, title, customer_id, status, customer_visible_status, customer_visible_progress")
    .eq("assigned_worker_id", decision.context.userId)
    .is("archived_at", null);
  if (projectsError) {
    return apiErrorResponse(projectsError, "api/portals/worker/messages", 500);
  }
  if (!projects?.length) {
    return NextResponse.json({ projects: [], messages: [] });
  }
  const visibleProjects = projectId
    ? projects.filter((project) => project.id === projectId)
    : projects;
  if (projectId && !visibleProjects.length) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }
  const projectIds = visibleProjects.map((project) => project.id);
  let messageQuery = supabase
    .from("project_messages")
    .select("id, project_id, sender_id, message_type, body, created_at, visibility")
    .in("project_id", projectIds)
    .in("message_type", ["CUSTOMER", "ADMIN_WORKER"])
    .order("created_at", { ascending: false })
    .limit(51);
  if (before) messageQuery = messageQuery.lt("created_at", before);
  const { data: messages, error } = await messageQuery;
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/messages", 500);
  }
  const pageMessages = (messages ?? []).slice(0, 50);
  const customerIds = [...new Set(visibleProjects.map((project) => project.customer_id))];
  const [sendersResult, customersResult] = await Promise.all([
    pageMessages.length
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", [...new Set(pageMessages.map((message) => message.sender_id))])
      : Promise.resolve({ data: [], error: null }),
    customerIds.length
      ? supabase.from("profiles").select("id, full_name").in("id", customerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (sendersResult.error || customersResult.error) {
    return apiErrorResponse(sendersResult.error?.message ?? customersResult.error?.message, "api/portals/worker/messages", 500);
  }
  const projectMap = new Map(
    visibleProjects.map((project) => [
      project.id,
      {
        id: project.id,
        title: project.title,
        status: project.status,
        customer_visible_status: project.customer_visible_status,
        customer_visible_progress: project.customer_visible_progress,
        customer_name:
          customersResult.data?.find((customer) => customer.id === project.customer_id)
            ?.full_name ?? "Customer",
      },
    ])
  );
  const senderMap = new Map((sendersResult.data ?? []).map((sender) => [sender.id, sender]));
  return NextResponse.json({
    projects: visibleProjects.map((project) => projectMap.get(project.id)),
    messages: pageMessages
      .reverse()
      .map((message) => ({
        ...message,
        project: projectMap.get(message.project_id) ?? null,
        sender: senderMap.get(message.sender_id) ?? null,
      })),
    hasMore: (messages?.length ?? 0) > 50,
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "worker:update_progress",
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
    .select("id, title, customer_id")
    .eq("id", parsed.data.projectId)
    .eq("assigned_worker_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/worker/messages", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }

  const { data: rateAllowed, error: rateError } = await supabase.rpc(
    "consume_project_message_rate_limit",
    { p_user_id: decision.context.userId, p_project_id: project.id }
  );
  if (rateError) {
    return apiErrorResponse(rateError, "api/portals/worker/messages", 500);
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
    message_type: parsed.data.messageType,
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
    return apiErrorResponse(messageError, "api/portals/worker/messages", 500);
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
      return apiErrorResponse(error, "api/portals/worker/messages", 500);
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
    return apiErrorResponse(adminsError, "api/portals/worker/messages", 500);
  }
  const recipients = [...new Set([
    ...(admins ?? []).map((row) => row.user_id),
    ...(savedMessage.message_type === "CUSTOMER" ? [project.customer_id] : []),
  ])];
  if (recipients.length) {
    const { error: notificationError } = await supabase
      .from("project_notifications")
      .upsert(
        [...new Set(recipients)].map((recipientId) => ({
          recipient_id: recipientId,
          project_id: project.id,
          event_key: `PROJECT_MESSAGE:${savedMessage.id}:${recipientId}`,
          title: "New project message",
          body: project.title,
        })),
        { onConflict: "recipient_id,event_key", ignoreDuplicates: true }
      );
    if (notificationError) {
      return apiErrorResponse(notificationError, "api/portals/worker/messages", 500);
    }
  }
  return NextResponse.json({ message: savedMessage }, { status: 201 });
}
