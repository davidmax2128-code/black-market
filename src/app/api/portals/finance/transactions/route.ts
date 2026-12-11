import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "finance:view_transactions",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: transactions }, { data: invoices }] = await Promise.all([
    supabase
      .from("financial_transactions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("invoices")
      .select("*")
      .order("issued_at", { ascending: false })
      .limit(100),
  ]);

  return NextResponse.json({
    transactions: transactions ?? [],
    invoices: invoices ?? [],
  });
}

const financeActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("prepare_record"),
    transactionType: z.enum(["REVENUE", "EXPENSE", "REFUND", "PAYOUT"]),
    referenceCode: z.string().min(3).max(60),
    amountCents: z.number().int().min(1),
    description: z.string().max(400),
  }),
  z.object({
    action: z.literal("approve_payout"),
    transactionId: z.string().uuid(),
  }),
]);

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = financeActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid finance payload." }, { status: 400 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const adminClient = createSupabaseAdminClient();

  if (parsed.data.action === "approve_payout") {
    // Sensitive financial approval requires SUPER_ADMIN + recent MFA
    const decision = await requireApiAuth({
      portal: "FINANCE",
      requiredPermission: "finance:approve_payout",
      requireRecentMfa: true,
    });
    if (!decision.allowed) {
      return NextResponse.json(
        { error: decision.message, code: decision.code },
        { status: decision.status }
      );
    }

    const { data: tx } = await adminClient
      .from("financial_transactions")
      .select("prepared_by, status")
      .eq("id", parsed.data.transactionId)
      .maybeSingle();

    if (!tx) {
      return NextResponse.json({ error: "Transaction not found." }, { status: 404 });
    }
    if (tx.prepared_by === decision.context.userId) {
      return NextResponse.json(
        { error: "Dual-control violation: preparer cannot self-approve payout." },
        { status: 403 }
      );
    }

    const { error } = await adminClient
      .from("financial_transactions")
      .update({
        status: "APPROVED",
        approved_by: decision.context.userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.transactionId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await recordAuditLog(adminClient, {
      actorId: decision.context.userId,
      action: "FINANCE_PAYOUT_APPROVED",
      targetResource: `financial_transactions:${parsed.data.transactionId}`,
      ipAddress,
      userAgent,
    });

    return NextResponse.json({ ok: true });
  }

  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "finance:prepare_payouts",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("financial_transactions")
    .insert({
      transaction_type: parsed.data.transactionType,
      reference_code: parsed.data.referenceCode,
      amount_cents: parsed.data.amountCents,
      description: parsed.data.description,
      status:
        parsed.data.transactionType === "PAYOUT" ||
        parsed.data.transactionType === "REFUND"
          ? "PENDING_APPROVAL"
          : "RECORDED",
      prepared_by: decision.context.userId,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await recordAuditLog(adminClient, {
    actorId: decision.context.userId,
    action: "FINANCE_RECORD_CREATED",
    targetResource: `financial_transactions:${data.id}`,
    newValue: {
      type: data.transaction_type,
      amount_cents: data.amount_cents,
      status: data.status,
    },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({ transaction: data }, { status: 201 });
}
