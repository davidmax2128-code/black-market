import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = {
  params: Promise<{ submissionId: string; deliverableId: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "finance:reports",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const { submissionId, deliverableId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: link, error: linkError } = await supabase
    .from("project_completion_submission_deliverables")
    .select("deliverable_id")
    .eq("submission_id", submissionId)
    .eq("deliverable_id", deliverableId)
    .maybeSingle();
  if (linkError) {
    return apiErrorResponse(linkError, "api/portals/finance/completed-work/[submissionId]/deliverables/[deliverableId]", 500);
  }
  if (!link) {
    return NextResponse.json(
      { error: "This file is not attached to the completion record." },
      { status: 404 }
    );
  }

  const { data: file, error: fileError } = await supabase
    .from("worker_deliverables")
    .select("file_path, file_name")
    .eq("id", deliverableId)
    .maybeSingle();
  if (fileError) {
    return apiErrorResponse(fileError, "api/portals/finance/completed-work/[submissionId]/deliverables/[deliverableId]", 500);
  }
  if (!file) {
    return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
  }

  const { data: signed, error: signedError } = await supabase.storage
    .from("nexora-project-files")
    .createSignedUrl(file.file_path, 60, {
      download: file.file_name || true,
    });
  if (signedError) {
    return apiErrorResponse(signedError, "api/portals/finance/completed-work/[submissionId]/deliverables/[deliverableId]", 500);
  }
  return NextResponse.redirect(signed.signedUrl);
}
