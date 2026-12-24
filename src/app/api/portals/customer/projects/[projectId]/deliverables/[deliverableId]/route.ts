import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = {
  params: Promise<{ projectId: string; deliverableId: string }>;
};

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
  const { projectId, deliverableId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: deliverable, error } = await supabase
    .from("worker_deliverables")
    .select("id, file_path, file_name, expires_at, deleted_at")
    .eq("id", deliverableId)
    .eq("project_id", projectId)
    .eq("review_status", "APPROVED")
    .eq("customer_visible", true)
    .maybeSingle();
  if (error) {
    return apiErrorResponse(error, "api/portals/customer/projects/[projectId]/deliverables/[deliverableId]", 500);
  }
  if (!deliverable) {
    return NextResponse.json({ error: "Approved deliverable not found." }, { status: 404 });
  }
  if (
    deliverable.deleted_at ||
    (deliverable.expires_at &&
      new Date(deliverable.expires_at).getTime() <= Date.now())
  ) {
    return NextResponse.json(
      { error: "This approved deliverable expired after 48 hours and is no longer available." },
      { status: 410 }
    );
  }
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("id", projectId)
    .eq("customer_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/customer/projects/[projectId]/deliverables/[deliverableId]", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  const { data: signed, error: signedError } = await supabase.storage
    .from("nexora-project-files")
    .createSignedUrl(deliverable.file_path, 60, {
      download: deliverable.file_name || true,
    });
  if (signedError) {
    return apiErrorResponse(signedError, "api/portals/customer/projects/[projectId]/deliverables/[deliverableId]", 500);
  }
  return NextResponse.redirect(signed.signedUrl);
}
