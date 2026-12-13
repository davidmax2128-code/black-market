import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const taskUpdateSchema = z.object({
  taskId: z.string().uuid(),
  status: z.enum([
    "NOT_STARTED",
    "IN_PROGRESS",
    "WAITING_FOR_INFORMATION",
    "BLOCKED",
    "SUBMITTED_FOR_REVIEW",
  ]),
  note: z.string().trim().max(2000).default(""),
});

const allowedTransitions: Record<string, string[]> = {
  NOT_STARTED: ["IN_PROGRESS", "WAITING_FOR_INFORMATION", "BLOCKED"],
  IN_PROGRESS: ["WAITING_FOR_INFORMATION", "BLOCKED", "SUBMITTED_FOR_REVIEW"],
  WAITING_FOR_INFORMATION: ["IN_PROGRESS", "BLOCKED"],
  BLOCKED: ["IN_PROGRESS", "WAITING_FOR_INFORMATION"],
  REVISION_REQUIRED: ["IN_PROGRESS", "SUBMITTED_FOR_REVIEW"],
};

export async function GET() {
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

  const supabase = createSupabaseAdminClient();
  const { data: projects, error: projectsError } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("assigned_worker_id", decision.context.userId);
  if (projectsError) {
    return NextResponse.json({ error: projectsError.message }, { status: 500 });
  }
  if (!projects?.length) {
    return NextResponse.json({ tasks: [] });
  }
  const { data: tasks, error } = await supabase
    .from("project_tasks")
    .select("id, project_id, title, description, required_deliverable, status, priority, deadline, submitted_at, completed_at, updated_at")
    .eq("assigned_worker_id", decision.context.userId)
    .in("project_id", projects.map((project) => project.id))
    .order("deadline", { ascending: true, nullsFirst: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ tasks: tasks ?? [] });
}

export async function PATCH(request: Request) {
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
  const parsed = taskUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task update." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: task, error: taskError } = await supabase
    .from("project_tasks")
    .select("id, project_id, title, status, assigned_worker_id")
    .eq("id", parsed.data.taskId)
    .eq("assigned_worker_id", decision.context.userId)
    .maybeSingle();
  if (taskError) {
    return NextResponse.json({ error: taskError.message }, { status: 500 });
  }
  if (!task) {
    return NextResponse.json({ error: "Assigned task not found." }, { status: 404 });
  }
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("id", task.project_id)
    .eq("assigned_worker_id", decision.context.userId)
    .maybeSingle();
  if (projectError) {
    return NextResponse.json({ error: projectError.message }, { status: 500 });
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }
  if (!(allowedTransitions[task.status] ?? []).includes(parsed.data.status)) {
    return NextResponse.json(
      { error: `Task cannot move from ${task.status} to ${parsed.data.status}.` },
      { status: 409 }
    );
  }

  if (parsed.data.status === "SUBMITTED_FOR_REVIEW") {
    const { count, error: attachmentError } = await supabase
      .from("task_attachments")
      .select("id", { count: "exact", head: true })
      .eq("task_id", task.id)
      .eq("attachment_kind", "DELIVERABLE");
    if (attachmentError) {
      return NextResponse.json({ error: attachmentError.message }, { status: 500 });
    }
    if (!count) {
      return NextResponse.json(
        { error: "Upload a deliverable for this task before submitting it for review." },
        { status: 400 }
      );
    }
  }

  const { data: updatedTask, error: updateError } = await supabase
    .from("project_tasks")
    .update({
      status: parsed.data.status,
      submitted_at:
        parsed.data.status === "SUBMITTED_FOR_REVIEW"
          ? new Date().toISOString()
          : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", task.id)
    .eq("assigned_worker_id", decision.context.userId)
    .select("id, project_id, title, status, deadline, submitted_at, updated_at")
    .single();
  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  const [historyResult, activityResult] = await Promise.all([
    supabase.from("task_updates").insert({
      task_id: task.id,
      project_id: task.project_id,
      actor_id: decision.context.userId,
      old_status: task.status,
      new_status: parsed.data.status,
      note: parsed.data.note,
    }),
    supabase.from("worker_activity_logs").insert({
      project_id: task.project_id,
      task_id: task.id,
      actor_id: decision.context.userId,
      action: "TASK_STATUS_UPDATED",
      details: { from: task.status, to: parsed.data.status },
    }),
  ]);
  if (historyResult.error || activityResult.error) {
    return NextResponse.json(
      { error: historyResult.error?.message ?? activityResult.error?.message },
      { status: 500 }
    );
  }

  if (
    parsed.data.status === "SUBMITTED_FOR_REVIEW" ||
    parsed.data.status === "WAITING_FOR_INFORMATION" ||
    parsed.data.status === "BLOCKED"
  ) {
    const { data: admins, error: adminsError } = await supabase
      .from("user_roles")
      .select("user_id")
      .in("role", ["ADMIN", "SUPER_ADMIN"]);
    if (adminsError) {
      return NextResponse.json({ error: adminsError.message }, { status: 500 });
    }
    if (admins?.length) {
      const needsReview = parsed.data.status === "SUBMITTED_FOR_REVIEW";
      const needsClarification =
        parsed.data.status === "WAITING_FOR_INFORMATION";
      const eventKey = needsReview
        ? `TASK_REVIEW:${task.id}:${updatedTask.submitted_at ?? updatedTask.updated_at}`
        : `TASK_CLARIFICATION:${task.id}:${updatedTask.updated_at}`;
      const { error: notificationError } = await supabase
        .from("project_notifications")
        .insert(
          admins.map(({ user_id }) => ({
            recipient_id: user_id,
            project_id: task.project_id,
            event_key: `${eventKey}:${user_id}`,
            title: needsReview
              ? "Task submitted for review"
              : needsClarification
                ? "Worker needs project information"
                : "Worker reported a blocked task",
            body: parsed.data.note || task.title,
          }))
        );
      if (notificationError) {
        return NextResponse.json({ error: notificationError.message }, { status: 500 });
      }
    }
  }

  return NextResponse.json({ task: updatedTask });
}
