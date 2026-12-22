import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { apiErrorResponse } from "@/lib/api/error-response";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const exportSchema = z
  .object({
    role: z.enum(["CUSTOMER", "WORKER"]),
    userIds: z.array(z.string().uuid()).min(1).max(1000),
  })
  .refine((value) => new Set(value.userIds).size === value.userIds.length, {
    message: "Duplicate account IDs are not allowed.",
  });

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "directories:manage",
    requireRecentMfa: true,
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = exportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid directory export." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: scheduledCount, error } = await supabase.rpc(
    "schedule_finance_exported_account_purge",
    {
      p_actor_id: decision.context.userId,
      p_role: parsed.data.role,
      p_user_ids: parsed.data.userIds,
    }
  );
  if (error) {
    return apiErrorResponse(error, "api/portals/finance/exports", 409);
  }
  if (scheduledCount !== parsed.data.userIds.length) {
    return NextResponse.json(
      { error: "The complete export set could not be scheduled for deletion." },
      { status: 409 }
    );
  }

  return NextResponse.json({
    ok: true,
    scheduledCount,
    deleteWithinHours: 72,
  });
}
