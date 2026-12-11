import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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

  const supabase = await createSupabaseServerClient();
  // Strictly scoped to this worker's assigned projects (plus RLS defense-in-depth)
  let query = supabase
    .from("worker_projects")
    .select("*")
    .order("created_at", { ascending: false });

  if (decision.context.role === "WORKER") {
    query = query.eq("assigned_worker_id", decision.context.userId);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ projects: data ?? [] });
}

const progressSchema = z.object({
  projectId: z.string().uuid(),
  progressPercent: z.number().int().min(0).max(100),
  status: z.enum(["ASSIGNED", "IN_PROGRESS", "IN_REVIEW"]),
});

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
  const parsed = progressSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid project update." }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: project } = await supabase
    .from("worker_projects")
    .select("id, assigned_worker_id")
    .eq("id", parsed.data.projectId)
    .maybeSingle();

  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  if (
    decision.context.role === "WORKER" &&
    project.assigned_worker_id !== decision.context.userId
  ) {
    return NextResponse.json(
      { error: "Forbidden: you may only update projects assigned to you." },
      { status: 403 }
    );
  }

  const { data, error } = await supabase
    .from("worker_projects")
    .update({
      progress_percent: parsed.data.progressPercent,
      status: parsed.data.status,
    })
    .eq("id", parsed.data.projectId)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ project: data });
}
