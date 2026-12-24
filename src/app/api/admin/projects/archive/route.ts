import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const archiveSchema = z.object({
  projectId: z.string().uuid(),
  archived: z.boolean(),
});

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
  if (decision.context.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only Super Admin can archive or restore projects." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = archiveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid project archive request." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.rpc("set_worker_project_archived", {
    p_project_id: parsed.data.projectId,
    p_actor_id: decision.context.userId,
    p_archived: parsed.data.archived,
  });
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/archive", 409);
  }

  return NextResponse.json({ ok: true, archived: parsed.data.archived });
}
