import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "finance:reconcile",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = z
    .object({
      requestId: z.string().uuid(),
      decision: z.enum(["APPROVE", "REJECT"]),
      note: z.string().trim().max(500).optional(),
    })
    .safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid cancellation decision." },
      { status: 400 }
    );
  }

  const { data, error } = await createSupabaseAdminClient().rpc(
    "review_order_cancellation",
    {
      p_request_id: parsed.data.requestId,
      p_decision: parsed.data.decision,
      p_actor_id: decision.context.userId,
      p_review_note: parsed.data.note ?? "",
    }
  );
  if (error) {
    return NextResponse.json(
      { error: error.message || "Could not review cancellation request." },
      { status: error.code === "P0002" ? 404 : 409 }
    );
  }

  return NextResponse.json({ ok: true, result: data?.[0] ?? data });
}
