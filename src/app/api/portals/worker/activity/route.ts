import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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
    .select("id, title")
    .eq("assigned_worker_id", decision.context.userId)
    .is("archived_at", null);
  if (projectsError) {
    return apiErrorResponse(projectsError, "api/portals/worker/activity", 500);
  }
  if (!projects?.length) {
    return NextResponse.json({ activity: [] });
  }
  const { data: activity, error } = await supabase
    .from("worker_activity_logs")
    .select("id, project_id, task_id, actor_id, action, details, created_at")
    .in("project_id", projects.map((project) => project.id))
    .order("created_at", { ascending: false })
    .limit(30);
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/activity", 500);
  }
  const projectMap = new Map(projects.map((project) => [project.id, project.title]));
  return NextResponse.json({
    activity: (activity ?? []).map((item) => ({
      ...item,
      projectTitle: projectMap.get(item.project_id) ?? "Project",
    })),
  });
}
