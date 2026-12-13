import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("VERIFY_COMPENSATION"), claimId: z.string().uuid() }),
  z.object({ action: z.literal("PREPARE_PAYOUT"), claimId: z.string().uuid() }),
]);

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

  const supabase = createSupabaseAdminClient();
  const { data: submissions, error: submissionError } = await supabase
    .from("project_completion_submissions")
    .select(
      "id, project_id, order_id, customer_id, worker_id, product_id, project_title_snapshot, service_name_snapshot, completion_date, completion_description, tasks_completed, status, attempt_number, submitted_at, reviewed_at, delivered_at"
    )
    .order("submitted_at", { ascending: false })
    .limit(1000);
  if (submissionError) {
    return NextResponse.json(
      { error: "Could not load completion records for Finance." },
      { status: 500 }
    );
  }
  if (!submissions?.length) {
    return NextResponse.json({ submissions: [] });
  }

  const submissionIds = submissions.map((item) => item.id);
  const projectIds = [...new Set(submissions.map((item) => item.project_id))];
  const orderIds = [...new Set(submissions.map((item) => item.order_id))];
  const productIds = [...new Set(submissions.map((item) => item.product_id))];
  const accountIds = [
    ...new Set(submissions.flatMap((item) => [item.customer_id, item.worker_id])),
  ];
  const [
    projectsResult,
    ordersResult,
    productsResult,
    accountsResult,
    rulesResult,
    claimsResult,
    linksResult,
    invoicesResult,
    walletPaymentsResult,
  ] = await Promise.all([
    supabase
      .from("worker_projects")
      .select("id, title, service_name, order_id, status")
      .in("id", projectIds),
    supabase.from("orders").select("id, amount_cents, currency, status").in("id", orderIds),
    supabase.from("products").select("id, name, slug").in("id", productIds),
    supabase.from("profiles").select("id, full_name, email").in("id", accountIds),
    supabase
      .from("worker_compensation_rules")
      .select("id, project_id, worker_id, compensation_model, amount_cents, currency, terms, approved_by")
      .in("project_id", projectIds)
      .eq("active", true),
    supabase
      .from("worker_compensation_claims")
      .select("id, project_id, completion_submission_id, rule_id, worker_id, amount_cents, currency, status, submitted_at, verified_by, approved_by, paid_at")
      .in("completion_submission_id", submissionIds),
    supabase
      .from("project_completion_submission_deliverables")
      .select("submission_id, deliverable_id")
      .in("submission_id", submissionIds),
    supabase.from("invoices").select("order_id, status").in("order_id", orderIds),
    supabase
      .from("wallet_transactions")
      .select("order_id")
      .in("order_id", orderIds)
      .eq("transaction_type", "ORDER_PAYMENT")
      .eq("status", "COMPLETED"),
  ]);
  const failed = [
    projectsResult,
    ordersResult,
    productsResult,
    accountsResult,
    rulesResult,
    claimsResult,
    linksResult,
    invoicesResult,
    walletPaymentsResult,
  ].find((result) => result.error);
  if (failed?.error) {
    return NextResponse.json(
      { error: "Could not load Finance completion details: " + failed.error.message },
      { status: 500 }
    );
  }

  const claimIds = (claimsResult.data ?? []).map((item) => item.id);
  const deliverableIds = [...new Set((linksResult.data ?? []).map((item) => item.deliverable_id))];
  const [payoutsResult, deliverablesResult] = await Promise.all([
    claimIds.length
      ? supabase
          .from("worker_payouts")
          .select("id, compensation_claim_id, worker_id, amount_cents, currency, status, prepared_by, approved_at, paid_at, created_at")
          .in("compensation_claim_id", claimIds)
      : Promise.resolve({ data: [], error: null }),
    deliverableIds.length
      ? supabase
          .from("worker_deliverables")
          .select("id, file_name, content_type, file_size_bytes, review_status, version_number, submitted_at")
          .in("id", deliverableIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (payoutsResult.error || deliverablesResult.error) {
    return NextResponse.json(
      { error: payoutsResult.error?.message ?? deliverablesResult.error?.message },
      { status: 500 }
    );
  }

  const projectById = new Map((projectsResult.data ?? []).map((item) => [item.id, item]));
  const orderById = new Map((ordersResult.data ?? []).map((item) => [item.id, item]));
  const productById = new Map((productsResult.data ?? []).map((item) => [item.id, item]));
  const accountById = new Map((accountsResult.data ?? []).map((item) => [item.id, item]));
  const ruleByProject = new Map((rulesResult.data ?? []).map((item) => [item.project_id, item]));
  const claimBySubmission = new Map(
    (claimsResult.data ?? []).map((item) => [item.completion_submission_id, item])
  );
  const payoutByClaim = new Map(
    (payoutsResult.data ?? []).map((item) => [item.compensation_claim_id, item])
  );
  const deliverableById = new Map((deliverablesResult.data ?? []).map((item) => [item.id, item]));
  const filesBySubmission = new Map<
    string,
    Array<{
      id: string;
      file_name: string;
      content_type: string;
      file_size_bytes: number;
      review_status: string;
      version_number: number;
      submitted_at: string;
    }>
  >();
  for (const link of linksResult.data ?? []) {
    const file = deliverableById.get(link.deliverable_id);
    if (file) {
      filesBySubmission.set(link.submission_id, [
        ...(filesBySubmission.get(link.submission_id) ?? []),
        file,
      ]);
    }
  }
  const paidInvoices = new Set(
    (invoicesResult.data ?? [])
      .filter((item) => item.status === "PAID")
      .map((item) => item.order_id)
  );
  const paidWalletOrders = new Set((walletPaymentsResult.data ?? []).map((item) => item.order_id));

  return NextResponse.json({
    submissions: submissions.map((item) => {
      const claim = claimBySubmission.get(item.id) ?? null;
      return {
        ...item,
        project: projectById.get(item.project_id) ?? null,
        order: orderById.get(item.order_id) ?? null,
        product: productById.get(item.product_id) ?? null,
        customer: accountById.get(item.customer_id) ?? null,
        worker: accountById.get(item.worker_id) ?? null,
        compensation: ruleByProject.get(item.project_id) ?? null,
        claim,
        payout: claim ? payoutByClaim.get(claim.id) ?? null : null,
        paymentStatus:
          paidInvoices.has(item.order_id) && paidWalletOrders.has(item.order_id)
            ? "VERIFIED"
            : "NOT_VERIFIED",
        deliverables: filesBySubmission.get(item.id) ?? [],
      };
    }),
  });
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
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
  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid Finance action." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const rpcName =
    parsed.data.action === "VERIFY_COMPENSATION"
      ? "verify_worker_compensation_claim"
      : "prepare_worker_payout";
  const { data, error } = await supabase.rpc(rpcName, {
    p_claim_id: parsed.data.claimId,
    p_actor_id: decision.context.userId,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }
  return NextResponse.json({
    ok: true,
    recordId: data,
    execution: "disabled",
  });
}
