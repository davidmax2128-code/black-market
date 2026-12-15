import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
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

  const { data: summary, error } = await createSupabaseAdminClient().rpc(
    "get_finance_dashboard_summary"
  );

  if (error) {
    return apiErrorResponse(error, "api/portals/finance/dashboard");
  }

  return NextResponse.json({ summary });
}
