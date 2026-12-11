import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ fileId: string }> }
) {
  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:downloads",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const { fileId } = await context.params;
  const adminClient = createSupabaseAdminClient();
  const { data: file } = await adminClient
    .from("order_files")
    .select("file_path,orders!inner(customer_id)")
    .eq("id", fileId)
    .eq("orders.customer_id", decision.context.userId)
    .maybeSingle();

  if (!file) {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.storage
    .from("nexora-private-files")
    .createSignedUrl(file.file_path, 300);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Unable to open this file." }, { status: 400 });
  }

  return NextResponse.redirect(data.signedUrl);
}
