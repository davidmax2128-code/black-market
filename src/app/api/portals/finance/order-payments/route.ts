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

  const adminClient = createSupabaseAdminClient();
  const { data: submissions, error: submissionError } = await adminClient
    .from("manual_order_payment_submissions")
    .select("id, order_id, customer_id, receipt_number, amount_cents, utr_reference, evidence_path, status, submitted_at")
    .eq("status", "PENDING")
    .order("submitted_at", { ascending: true })
    .limit(100);
  if (submissionError) {
    console.error("Could not load pending direct order payments.", submissionError);
    return NextResponse.json({ error: "Could not load pending payment reviews." }, { status: 500 });
  }
  if (!submissions?.length) {
    return NextResponse.json(
      { submissions: [] },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  }

  const orderIds = [...new Set(submissions.map((submission) => submission.order_id))];
  const customerIds = [...new Set(submissions.map((submission) => submission.customer_id))];
  const [ordersResult, profilesResult] = await Promise.all([
    adminClient
      .from("orders")
      .select("id, service_type, status")
      .in("id", orderIds),
    adminClient
      .from("profiles")
      .select("id, full_name, email")
      .in("id", customerIds),
  ]);
  if (ordersResult.error || profilesResult.error) {
    console.error("Could not load direct order payment details.", ordersResult.error ?? profilesResult.error);
    return NextResponse.json({ error: "Could not load payment customer and order details." }, { status: 500 });
  }

  const orders = new Map((ordersResult.data ?? []).map((order) => [order.id, order]));
  const customers = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile]));
  const results = await Promise.all(
    submissions.map(async (submission) => {
      const evidenceResult = submission.evidence_path
        ? await adminClient.storage
            .from("nexora-private-files")
            .createSignedUrl(submission.evidence_path, 300)
        : null;
      if (evidenceResult?.error) {
        console.error("Could not create a private payment evidence link.", evidenceResult.error);
        throw new Error("Could not securely load payment evidence.");
      }
      return {
        id: submission.id,
        orderId: submission.order_id,
        customerId: submission.customer_id,
        customerName: customers.get(submission.customer_id)?.full_name ?? "Customer",
        customerEmail: customers.get(submission.customer_id)?.email ?? "",
        serviceName: orders.get(submission.order_id)?.service_type ?? "Service order",
        orderStatus: orders.get(submission.order_id)?.status ?? "UNKNOWN",
        receiptNumber: submission.receipt_number,
        amountCents: submission.amount_cents,
        utrReference: submission.utr_reference,
        evidenceUrl: evidenceResult?.data.signedUrl ?? null,
        submittedAt: submission.submitted_at,
      };
    })
  ).catch((error: unknown) => {
    console.error("Could not prepare direct order payment review records.", error);
    return null;
  });
  if (!results) {
    return NextResponse.json({ error: "Could not securely load payment evidence." }, { status: 500 });
  }

  return NextResponse.json(
    { submissions: results },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
