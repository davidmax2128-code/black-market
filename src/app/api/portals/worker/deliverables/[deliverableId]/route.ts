import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ deliverableId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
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
  const { deliverableId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: deliverable, error } = await supabase
    .from("worker_deliverables")
    .select("id, project_id, file_path, file_name")
    .eq("id", deliverableId)
    .maybeSingle();
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/deliverables/[deliverableId]", 500);
  }
  if (!deliverable) {
    return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
  }
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("id", deliverable.project_id)
    .eq("assigned_worker_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/worker/deliverables/[deliverableId]", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }
  const { data: signed, error: signedError } = await supabase.storage
    .from("nexora-project-files")
    .createSignedUrl(deliverable.file_path, 60, {
      download: deliverable.file_name || true,
    });
  if (signedError) {
    return apiErrorResponse(signedError, "api/portals/worker/deliverables/[deliverableId]", 500);
  }
  return NextResponse.redirect(signed.signedUrl);
}
