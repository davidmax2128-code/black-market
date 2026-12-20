import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: expired, error: lookupError } = await supabase
    .from("worker_deliverables")
    .select("id, file_path")
    .eq("review_status", "APPROVED")
    .eq("customer_visible", true)
    .is("deleted_at", null)
    .lte("expires_at", new Date().toISOString())
    .not("file_path", "is", null);

  if (lookupError) {
    console.error("Could not look up expired deliverables.", lookupError);
    return NextResponse.json(
      { error: "Could not look up expired deliverables." },
      { status: 500 }
    );
  }

  let deletedObjects = 0;
  let failedObjects = 0;
  for (const deliverable of expired ?? []) {
    if (!deliverable.file_path) continue;
    const { error: removeError } = await supabase.storage
      .from("nexora-project-files")
      .remove([deliverable.file_path]);
    if (removeError) {
      failedObjects += 1;
      console.error("Could not delete expired deliverable.", {
        deliverableId: deliverable.id,
        error: removeError.message,
      });
      continue;
    }

    const { error: updateError } = await supabase
      .from("worker_deliverables")
      .update({
        deleted_at: new Date().toISOString(),
        customer_visible: false,
        file_path: "",
      })
      .eq("id", deliverable.id)
      .eq("customer_visible", true);
    if (updateError) {
      failedObjects += 1;
      console.error("Could not finalize expired deliverable cleanup.", {
        deliverableId: deliverable.id,
        error: updateError.message,
      });
      continue;
    }
    deletedObjects += 1;
  }

  return NextResponse.json({
    ok: true,
    deletedObjects,
    failedObjects,
  });
}
