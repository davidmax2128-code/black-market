import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const messageSchema = z.object({
  projectId: z.string().uuid(),
  body: z.string().trim().min(2).max(4000),
  messageType: z.enum(["CUSTOMER", "ADMIN_WORKER", "INTERNAL"]).default("ADMIN_WORKER"),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "projects:assign",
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
    return NextResponse.json({ error: "Invalid project message." }, { status: 400 });
  }
  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, title, assigned_worker_id, customer_id")
    .eq("id", parsed.data.projectId)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/admin/projects/messages", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const { data: rateAllowed, error: rateError } = await supabase.rpc(
    "consume_project_message_rate_limit",
    { p_user_id: decision.context.userId, p_project_id: project.id }
  );
  if (rateError) {
    return apiErrorResponse(rateError, "api/admin/projects/messages", 500);
  }
  if (!rateAllowed) {
    return NextResponse.json(
      { error: "Message limit reached. Try again in a minute." },
      { status: 429 }
    );
  }
  const { data: message, error: messageError } = await supabase
    .from("project_messages")
    .insert({
      project_id: project.id,
      sender_id: decision.context.userId,
      message_type: parsed.data.messageType,
      body: parsed.data.body,
    })
    .select("id, project_id, sender_id, message_type, body, created_at")
    .single();
  if (messageError) {
    return apiErrorResponse(messageError, "api/admin/projects/messages", 500);
  }
  const recipientId = parsed.data.messageType === "CUSTOMER"
    ? project.customer_id
    : parsed.data.messageType === "ADMIN_WORKER"
      ? project.assigned_worker_id
      : null;
  if (recipientId) {
    const { error: notificationError } = await supabase
      .from("project_notifications")
      .upsert({
        recipient_id: recipientId,
        project_id: project.id,
        event_key: `ADMIN_MESSAGE:${message.id}:${recipientId}`,
        title: "New project message",
        body: project.title,
      }, { onConflict: "recipient_id,event_key", ignoreDuplicates: true });
    if (notificationError) {
      return apiErrorResponse(notificationError, "api/admin/projects/messages", 500);
    }
  }
  return NextResponse.json({ message }, { status: 201 });
}
