import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateFinanceDashboard,
  type FinanceLedgerTransaction,
} from "@/lib/payments/finance-dashboard";

const PAGE_SIZE = 1000;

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

  const adminClient = createSupabaseAdminClient();
  const transactions: FinanceLedgerTransaction[] = [];
  const walletPayments: Array<{ amount_cents: number }> = [];

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await adminClient
      .from("financial_transactions")
      .select(
        "id, transaction_type, reference_code, amount_cents, description, status, created_at"
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return NextResponse.json(
        { error: "Unable to load Finance ledger transactions." },
        { status: 500 }
      );
    }

    transactions.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await adminClient
      .from("wallet_transactions")
      .select("amount_cents")
      .eq("transaction_type", "ORDER_PAYMENT")
      .eq("status", "COMPLETED")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      return NextResponse.json(
        { error: "Unable to load completed customer wallet payments." },
        { status: 500 }
      );
    }

    walletPayments.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }

  return NextResponse.json({
    summary: calculateFinanceDashboard(transactions, walletPayments),
  });
}
