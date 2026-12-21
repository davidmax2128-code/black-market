import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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

  const requestedProjectId = new URL(request.url).searchParams.get("projectId");
  const parsedProjectId =
    requestedProjectId === null
      ? null
      : z.string().uuid().safeParse(requestedProjectId);
  if (parsedProjectId && !parsedProjectId.success) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  let projectQuery = supabase
    .from("worker_projects")
    .select("id, order_id, title, service_name, project_category, customer_visible_progress, customer_visible_status, status, deadline, created_at, updated_at")
    .eq("customer_id", decision.context.userId)
    .is("archived_at", null)
    .order("created_at", { ascending: false });
  if (parsedProjectId?.success) {
    projectQuery = projectQuery.eq("id", parsedProjectId.data);
  }
  const { data: projects, error } = await projectQuery;
  if (error) {
    return apiErrorResponse(error, "api/portals/customer/projects", 500);
  }
  if (!projects?.length) {
    return NextResponse.json({ projects: [] });
  }

  const projectIds = projects.map((project) => project.id);
  const [
    updatesResult,
    milestonesResult,
    deliverablesResult,
    messagesResult,
    completionsResult,
  ] = await Promise.all([
    supabase
      .from("customer_project_updates")
      .select("id, project_id, title, body, created_at")
      .in("project_id", projectIds)
      .eq("status", "APPROVED")
      .order("created_at", { ascending: false }),
    supabase
      .from("project_milestones")
      .select("id, project_id, title, position, status")
      .in("project_id", projectIds)
      .eq("customer_visible", true)
      .order("position", { ascending: true }),
    supabase
      .from("worker_deliverables")
      .select("id, project_id, file_name, summary, version_number, submitted_at, approved_at, expires_at, deleted_at")
      .in("project_id", projectIds)
      .eq("review_status", "APPROVED")
      .eq("customer_visible", true)
      .order("submitted_at", { ascending: false }),
    supabase
      .from("project_messages")
      .select("id, project_id, sender_id, body, created_at")
      .in("project_id", projectIds)
      .eq("message_type", "CUSTOMER")
      .order("created_at", { ascending: true }),
    supabase
      .from("project_completion_submissions")
      .select("id, project_id, status, completion_date, delivered_at")
      .in("project_id", projectIds)
      .in("status", ["APPROVED", "DELIVERED", "CLOSED"])
      .order("attempt_number", { ascending: false }),
  ]);
  const queryError = [
    updatesResult,
    milestonesResult,
    deliverablesResult,
    messagesResult,
    completionsResult,
  ].find((result) => result.error);
  if (queryError?.error) {
    return apiErrorResponse(queryError.error, "api/portals/customer/projects", 500);
  }

  const groupByProject = <T extends { project_id: string }>(rows: T[]) => {
    const grouped = new Map<string, T[]>();
    for (const row of rows) {
      grouped.set(row.project_id, [...(grouped.get(row.project_id) ?? []), row]);
    }
    return grouped;
  };
  const updates = groupByProject(updatesResult.data ?? []);
  const milestones = groupByProject(milestonesResult.data ?? []);
  const deliverables = groupByProject(
    (deliverablesResult.data ?? []).filter(
      (deliverable) => !deliverable.deleted_at
    )
  );
  const messages = groupByProject(messagesResult.data ?? []);
  const completions = groupByProject(completionsResult.data ?? []);

  return NextResponse.json({
    projects: projects.map((project) => ({
      ...project,
      updates: updates.get(project.id) ?? [],
      milestones: milestones.get(project.id) ?? [],
      deliverables: deliverables.get(project.id) ?? [],
      messages: messages.get(project.id) ?? [],
      completion: completions.get(project.id)?.[0] ?? null,
    })),
  });
}
