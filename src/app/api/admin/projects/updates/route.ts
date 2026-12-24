import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const reviewSchema = z.object({
  updateId: z.string().uuid(),
  approved: z.boolean(),
});

export async function GET() {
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
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("customer_project_updates")
    .select("id, project_id, submitted_by, title, body, status, created_at")
    .eq("status", "PENDING_REVIEW")
    .order("created_at", { ascending: true });
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/updates", 500);
  }
  const projectIds = [...new Set((data ?? []).map((item) => item.project_id))];
  const { data: projects, error: projectError } = projectIds.length
    ? await supabase
        .from("worker_projects")
        .select("id, title, customer_id")
        .in("id", projectIds)
    : { data: [], error: null };
  if (projectError) {
    return apiErrorResponse(projectError, "api/admin/projects/updates", 500);
  }
  const projectMap = new Map((projects ?? []).map((project) => [project.id, project]));
  return NextResponse.json({
    updates: (data ?? []).map((update) => ({
      ...update,
      project: projectMap.get(update.project_id) ?? null,
    })),
  });
}

export async function PATCH(request: Request) {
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
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid progress review." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.rpc("approve_customer_project_update", {
    p_update_id: parsed.data.updateId,
    p_reviewer_id: decision.context.userId,
    p_approved: parsed.data.approved,
  });
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/updates", 409);
  }
  return NextResponse.json({ ok: true });
}
