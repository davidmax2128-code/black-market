import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const reviewSchema = z.object({
  transactionId: z.string().uuid(),
  decision: z.enum(["APPROVE", "REJECT"]),
});

const reviewResultSchema = z.object({
  transaction_id: z.string().uuid(),
  amount_cents: z.number().int().positive(),
  status: z.enum(["COMPLETED", "REJECTED"]),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected.", code: "ORIGIN_REJECTED" },
      { status: 403 }
    );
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
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide a valid wallet deposit and review decision.", code: "INVALID_INPUT" },
      { status: 400 }
    );
  }

  const requestId = randomUUID();
  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const { data, error } = await createSupabaseAdminClient().rpc(
    "review_wallet_deposit",
    {
      p_transaction_id: parsed.data.transactionId,
      p_decision: parsed.data.decision,
      p_actor_id: decision.context.userId,
      p_request_id: requestId,
      p_ip_address: ipAddress,
      p_user_agent: userAgent,
    }
  );

  if (error?.code === "P0002") {
    return NextResponse.json(
      { error: "Wallet deposit not found.", code: "DEPOSIT_NOT_FOUND" },
      { status: 404 }
    );
  }
  if (error?.code === "P0001") {
    return NextResponse.json(
      {
        error: "This deposit has already been reviewed or is not eligible.",
        code: "DEPOSIT_NOT_PENDING",
      },
      { status: 409 }
    );
  }
  if (error) {
    return apiErrorResponse(error, "api/portals/finance/wallet-deposits/review");
  }

  const result = reviewResultSchema.safeParse(
    Array.isArray(data) ? data[0] : data
  );
  if (!result.success) {
    return apiErrorResponse(
      new Error("Wallet deposit review RPC returned an invalid result."),
      "api/portals/finance/wallet-deposits/review"
    );
  }

  return NextResponse.json({
    ok: true,
    transaction: {
      id: result.data.transaction_id,
      amountCents: result.data.amount_cents,
      status: result.data.status,
    },
  });
}
