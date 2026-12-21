import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ orderId: string; fileId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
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
  const { orderId, fileId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: file, error } = await supabase
    .from("order_files")
    .select("file_path, file_name")
    .eq("id", fileId)
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/orders/[orderId]/files/[fileId]", 500);
  }
  if (!file) {
    return NextResponse.json({ error: "Customer reference file not found." }, { status: 404 });
  }
  const { data: signed, error: signedError } = await supabase.storage
    .from("nexora-private-files")
    .createSignedUrl(file.file_path, 60, { download: file.file_name });
  if (signedError) {
    return apiErrorResponse(signedError, "api/admin/projects/orders/[orderId]/files/[fileId]", 500);
  }
  return NextResponse.redirect(signed.signedUrl);
}
