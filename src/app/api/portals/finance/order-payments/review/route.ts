import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const reviewSchema = z.object({
  submissionId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z.string().trim().max(500).optional(),
});

const reviewResultSchema = z.object({
  submission_id: z.string().uuid(),
  order_id: z.string().uuid(),
  receipt_number: z.string(),
  status: z.enum(["APPROVED", "REJECTED"]),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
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

  const body: unknown = await request.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Provide a valid payment review decision." }, { status: 400 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const { data, error } = await createSupabaseAdminClient().rpc(
    "review_manual_order_payment",
    {
      p_submission_id: parsed.data.submissionId,
      p_decision: parsed.data.decision,
      p_actor_id: decision.context.userId,
      p_review_note: parsed.data.note ?? "",
      p_request_id: randomUUID(),
      p_ip_address: ipAddress,
      p_user_agent: userAgent,
    }
  );
  if (error?.code === "P0002") {
    return NextResponse.json({ error: "Payment submission not found." }, { status: 404 });
  }
  if (error?.code === "P0001") {
    return NextResponse.json(
      { error: "This payment was already reviewed or its order is no longer pending." },
      { status: 409 }
    );
  }
  if (error) {
    return apiErrorResponse(error, "api/portals/finance/order-payments/review");
  }

  const row = Array.isArray(data) ? data[0] : data;
  const result = reviewResultSchema.safeParse(row);
  if (!result.success) {
    return apiErrorResponse(
      new Error("Direct order payment review RPC returned an invalid result."),
      "api/portals/finance/order-payments/review"
    );
  }
  return NextResponse.json({
    ok: true,
    submission: {
      id: result.data.submission_id,
      orderId: result.data.order_id,
      receiptNumber: result.data.receipt_number,
      status: result.data.status,
    },
  });
}
