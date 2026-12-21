import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const messageSchema = z.object({
  body: z.string().trim().min(2).max(4000),
});

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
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
  const { projectId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, order_id, title, service_name, project_category, customer_visible_progress, customer_visible_status, status, deadline, created_at, updated_at")
    .eq("id", projectId)
    .eq("customer_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/customer/projects/[projectId]", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const [
    updatesResult,
    milestonesResult,
    deliverablesResult,
    messagesResult,
    completionResult,
  ] =
    await Promise.all([
      supabase
        .from("customer_project_updates")
        .select("id, title, body, created_at")
        .eq("project_id", project.id)
        .eq("status", "APPROVED")
        .order("created_at", { ascending: false }),
      supabase
        .from("project_milestones")
        .select("id, title, position, status, completed_at")
        .eq("project_id", project.id)
        .eq("customer_visible", true)
        .order("position", { ascending: true }),
      supabase
        .from("worker_deliverables")
        .select("id, file_name, summary, version_number, submitted_at")
        .eq("project_id", project.id)
        .eq("review_status", "APPROVED")
        .eq("customer_visible", true)
        .order("submitted_at", { ascending: false }),
      supabase
        .from("project_messages")
        .select("id, sender_id, body, created_at")
        .eq("project_id", project.id)
        .eq("message_type", "CUSTOMER")
        .order("created_at", { ascending: true }),
      supabase
        .from("project_completion_submissions")
        .select("id, status, completion_date, delivered_at")
        .eq("project_id", project.id)
        .in("status", ["APPROVED", "DELIVERED", "CLOSED"])
        .order("attempt_number", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
  const failed = [
    updatesResult,
    milestonesResult,
    deliverablesResult,
    messagesResult,
    completionResult,
  ].find((result) => result.error);
  if (failed?.error) {
    return apiErrorResponse(failed.error, "api/portals/customer/projects/[projectId]", 500);
  }

  return NextResponse.json({
    project,
    updates: updatesResult.data ?? [],
    milestones: milestonesResult.data ?? [],
    deliverables: deliverablesResult.data ?? [],
    messages: messagesResult.data ?? [],
    completion: completionResult.data ?? null,
  });
}

export async function POST(request: Request, { params }: RouteContext) {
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
  const { projectId } = await params;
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
    .eq("id", projectId)
    .eq("customer_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/customer/projects/[projectId]", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const { data: message, error: messageError } = await supabase
    .from("project_messages")
    .insert({
      project_id: project.id,
      sender_id: decision.context.userId,
      message_type: "CUSTOMER",
      body: parsed.data.body,
    })
    .select("id, sender_id, body, created_at")
    .single();
  if (messageError) {
    return apiErrorResponse(messageError, "api/portals/customer/projects/[projectId]", 500);
  }

  const recipientIds = project.assigned_worker_id
    ? [project.assigned_worker_id]
    : [];
  const { data: admins, error: adminsError } = await supabase
    .from("user_roles")
    .select("user_id")
    .in("role", ["SUPER_ADMIN"]);
  if (adminsError) {
    return apiErrorResponse(adminsError, "api/portals/customer/projects/[projectId]", 500);
  }
  const recipients = [...new Set([...recipientIds, ...(admins ?? []).map((r) => r.user_id)])];
  if (recipients.length) {
    const { error: notificationError } = await supabase
      .from("project_notifications")
      .insert(
        recipients.map((recipientId) => ({
          recipient_id: recipientId,
          project_id: project.id,
          event_key: `CUSTOMER_MESSAGE:${message.id}:${recipientId}`,
          title: "New customer message",
          body: project.title,
        }))
      );
    if (notificationError) {
      return apiErrorResponse(notificationError, "api/portals/customer/projects/[projectId]", 500);
    }
  }
  return NextResponse.json({ message }, { status: 201 });
}
