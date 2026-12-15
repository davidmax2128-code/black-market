import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ deliverableId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const decision = await requireApiAuth({
    portal: "ADMIN",
    requiredPermission: "deliverables:approve",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  const { deliverableId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: file, error } = await supabase
    .from("worker_deliverables")
    .select("id, file_path, file_name")
    .eq("id", deliverableId)
    .maybeSingle();
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/deliverables/[deliverableId]", 500);
  }
  if (!file) {
    return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
  }
  const { data: signed, error: signedError } = await supabase.storage
    .from("nexora-project-files")
    .createSignedUrl(file.file_path, 60, { download: file.file_name || true });
  if (signedError) {
    return apiErrorResponse(signedError, "api/admin/projects/deliverables/[deliverableId]", 500);
  }
  return NextResponse.redirect(signed.signedUrl);
}
