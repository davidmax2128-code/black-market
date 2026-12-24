import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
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

  const supabase = createSupabaseAdminClient();
  const { data: requests, error } = await supabase
    .from("order_cancellation_requests")
    .select("id, order_id, customer_id, reason, status, requested_at")
    .eq("status", "PENDING")
    .order("requested_at", { ascending: true })
    .limit(100);
  if (error) {
    return NextResponse.json(
      { error: "Could not load pending cancellation requests." },
      { status: 500 }
    );
  }

  const orderIds = [...new Set((requests ?? []).map((request) => request.order_id))];
  const customerIds = [...new Set((requests ?? []).map((request) => request.customer_id))];
  const [orders, profiles] = await Promise.all([
    supabase.from("orders").select("id, service_type, amount_cents").in("id", orderIds),
    supabase.from("profiles").select("id, full_name, email").in("id", customerIds),
  ]);
  if (orders.error || profiles.error) {
    return NextResponse.json(
      { error: "Could not load cancellation request details." },
      { status: 500 }
    );
  }

  const orderMap = new Map((orders.data ?? []).map((order) => [order.id, order]));
  const profileMap = new Map((profiles.data ?? []).map((profile) => [profile.id, profile]));

  return NextResponse.json({
    requests: (requests ?? []).map((request) => ({
      id: request.id,
      orderId: request.order_id,
      customerId: request.customer_id,
      customerName: profileMap.get(request.customer_id)?.full_name ?? "Customer",
      customerEmail: profileMap.get(request.customer_id)?.email ?? "",
      serviceName: orderMap.get(request.order_id)?.service_type ?? "Service order",
      amountCents: orderMap.get(request.order_id)?.amount_cents ?? 0,
      reason: request.reason,
      requestedAt: request.requested_at,
    })),
  });
}
