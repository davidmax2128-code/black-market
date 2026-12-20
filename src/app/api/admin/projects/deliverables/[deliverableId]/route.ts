import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isAllowedOrigin } from "@/lib/auth/security-utils";

type RouteContext = { params: Promise<{ deliverableId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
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
    .select("id, file_path, file_name, deleted_at")
    .eq("id", deliverableId)
    .maybeSingle();
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/deliverables/[deliverableId]", 500);
  }
  if (!file) {
    return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
  }
  if (file.deleted_at || !file.file_path) {
    return NextResponse.json({ error: "Deliverable has been deleted." }, { status: 410 });
  }
  const { data: signed, error: signedError } = await supabase.storage
    .from("nexora-project-files")
    .createSignedUrl(file.file_path, 60, { download: file.file_name || true });
  if (signedError) {
    return apiErrorResponse(signedError, "api/admin/projects/deliverables/[deliverableId]", 500);
  }
  return NextResponse.redirect(signed.signedUrl);
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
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
  const { data: file, error: lookupError } = await supabase
    .from("worker_deliverables")
    .select("id, project_id, file_path, file_name, deleted_at")
    .eq("id", deliverableId)
    .maybeSingle();
  if (lookupError) {
    return apiErrorResponse(lookupError, "api/admin/projects/deliverables/[deliverableId]", 500);
  }
  if (!file) {
    return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
  }
  if (file.deleted_at) {
    return NextResponse.json({ ok: true, alreadyDeleted: true });
  }
  if (!file.file_path) {
    return NextResponse.json(
      { error: "This deliverable already has no downloadable file." },
      { status: 409 }
    );
  }

  const deletedAt = new Date().toISOString();
  const { error: updateError } = await supabase
    .from("worker_deliverables")
    .update({
      deleted_at: deletedAt,
      customer_visible: false,
      file_path: "",
    })
    .eq("id", deliverableId)
    .is("deleted_at", null);
  if (updateError) {
    return apiErrorResponse(updateError, "api/admin/projects/deliverables/[deliverableId]", 500);
  }

  const { error: removeError } = await supabase.storage
    .from("nexora-project-files")
    .remove([file.file_path]);
  if (removeError) {
    return apiErrorResponse(removeError, "api/admin/projects/deliverables/[deliverableId]", 500);
  }

  await supabase.from("worker_activity_logs").insert({
    project_id: file.project_id,
    actor_id: decision.context.userId,
    action: "DELIVERABLE_DELETED",
    details: {
      deliverable_id: file.id,
      file_name: file.file_name,
      deleted_at: deletedAt,
    },
  });

  return NextResponse.json({ ok: true });
}
