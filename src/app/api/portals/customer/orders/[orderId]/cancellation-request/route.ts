import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:orders",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const { orderId } = await context.params;
  const parsedOrderId = z.string().uuid().safeParse(orderId);
  if (!parsedOrderId.success) {
    return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const parsed = z
    .object({ reason: z.string().trim().max(500).optional() })
    .safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid cancellation request." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("request_order_cancellation", {
    p_order_id: parsedOrderId.data,
    p_customer_id: decision.context.userId,
    p_reason: parsed.data.reason ?? "",
  });
  if (error) {
    return NextResponse.json(
      { error: error.message || "Could not submit cancellation request." },
      { status: error.code === "P0002" ? 404 : 409 }
    );
  }

  return NextResponse.json({ ok: true, requestId: data }, { status: 201 });
}
