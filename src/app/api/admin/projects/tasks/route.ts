import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const createTaskSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(4000).default(""),
  requiredDeliverable: z.string().trim().max(1000).default(""),
  adminInstructions: z.string().trim().max(4000).default(""),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  weightPercent: z.number().positive().max(100).default(1),
  deadline: z.string().datetime().nullable().optional(),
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
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, assigned_worker_id")
    .eq("id", parsed.data.projectId)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/admin/projects/tasks", 500);
  }
  if (!project?.assigned_worker_id) {
    return NextResponse.json(
      { error: "Assign the project to an active worker before adding tasks." },
      { status: 409 }
    );
  }

  const { data: task, error: taskError } = await supabase
    .from("project_tasks")
    .insert({
      project_id: project.id,
      title: parsed.data.title,
      description: parsed.data.description,
      required_deliverable: parsed.data.requiredDeliverable,
      admin_instructions: parsed.data.adminInstructions,
      priority: parsed.data.priority,
      weight_percent: parsed.data.weightPercent,
      created_by: decision.context.userId,
      assigned_worker_id: project.assigned_worker_id,
      deadline: parsed.data.deadline ?? null,
    })
    .select("id, project_id, title, status, priority, deadline")
    .single();
  if (taskError) {
    return apiErrorResponse(taskError, "api/admin/projects/tasks", 500);
  }

  const [notificationResult, activityResult] = await Promise.all([
    supabase.from("project_notifications").insert({
      recipient_id: project.assigned_worker_id,
      project_id: project.id,
      event_key: `TASK_ASSIGNED:${task.id}`,
      title: "New task assigned",
      body: task.title,
    }),
    supabase.from("worker_activity_logs").insert({
      project_id: project.id,
      task_id: task.id,
      actor_id: decision.context.userId,
      action: "TASK_CREATED",
      details: { title: task.title, worker_id: project.assigned_worker_id },
    }),
  ]);
  if (notificationResult.error || activityResult.error) {
    return apiErrorResponse(notificationResult.error?.message ?? activityResult.error?.message, "api/admin/projects/tasks", 500);
  }
  return NextResponse.json({ task }, { status: 201 });
}
