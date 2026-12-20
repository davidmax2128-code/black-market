import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const reviewSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("REVIEW"),
    submissionId: z.string().uuid(),
    decision: z.enum([
      "UNDER_REVIEW",
      "APPROVED",
      "REVISION_REQUIRED",
      "REJECTED",
      "DELIVERED",
      "CLOSED",
    ]),
    reason: z.string().trim().max(2000).default(""),
  }),
  z.object({
    action: z.literal("APPROVE_COMPENSATION"),
    projectId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("APPROVE_PAYOUT"),
    payoutId: z.string().uuid(),
    reason: z.string().trim().max(1000).default(""),
  }),
]);

async function authorizeSuperAdmin() {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "deliverables:approve",
  });
  if (!decision.allowed) return decision;
  if (decision.context.role !== "SUPER_ADMIN") {
    return {
      allowed: false as const,
      status: 403 as const,
      code: "FORBIDDEN_PERMISSION" as const,
      message: "Only Super Admin can manage completion reviews.",
    };
  }
  return decision;
}

export async function GET() {
  const decision = await authorizeSuperAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: submissions, error: submissionError } = await supabase
    .from("project_completion_submissions")
    .select("*")
    .order("submitted_at", { ascending: false })
    .limit(1000);
  if (submissionError) {
    return NextResponse.json(
      { error: "Could not load worker completion submissions." },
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
    reviewsResult,
    historyResult,
    invoicesResult,
    walletPaymentsResult,
  ] = await Promise.all([
    supabase
      .from("worker_projects")
      .select("id, title, service_name, order_id, customer_id, assigned_worker_id, status")
      .in("id", projectIds),
    supabase
      .from("orders")
      .select("id, amount_cents, currency, status, product_id")
      .in("id", orderIds),
    supabase.from("products").select("id, name, slug").in("id", productIds),
    supabase.from("profiles").select("id, full_name, email").in("id", accountIds),
    supabase
      .from("worker_compensation_rules")
      .select("id, project_id, worker_id, compensation_model, amount_cents, currency, terms, approved_by, configured_by")
      .in("project_id", projectIds)
      .eq("active", true),
    supabase
      .from("worker_compensation_claims")
      .select("id, project_id, completion_submission_id, amount_cents, currency, status, submitted_at, verified_by, approved_by, paid_at")
      .in("completion_submission_id", submissionIds),
    supabase
      .from("project_completion_submission_deliverables")
      .select("submission_id, deliverable_id")
      .in("submission_id", submissionIds),
    supabase
      .from("completion_reviews")
      .select("id, submission_id, reviewer_id, decision, reason, created_at")
      .in("submission_id", submissionIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("completion_history")
      .select("id, submission_id, event_type, from_status, to_status, details, created_at")
      .in("submission_id", submissionIds)
      .order("created_at", { ascending: false }),
    supabase.from("invoices").select("order_id, status").in("order_id", orderIds),
    supabase
      .from("wallet_transactions")
      .select("order_id, transaction_type, status")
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
    reviewsResult,
    historyResult,
    invoicesResult,
    walletPaymentsResult,
  ].find((result) => result.error);
  if (failed?.error) {
    return apiErrorResponse(failed.error, "api/admin/completed-work");
  }

  const deliverableIds = [...new Set((linksResult.data ?? []).map((item) => item.deliverable_id))];
  const claimIds = (claimsResult.data ?? []).map((item) => item.id);
  const [deliverablesResult, payoutsResult] = await Promise.all([
    deliverableIds.length
      ? supabase
          .from("worker_deliverables")
          .select("id, file_name, content_type, file_size_bytes, summary, review_status, version_number, submitted_at, deleted_at")
          .in("id", deliverableIds)
      : Promise.resolve({ data: [], error: null }),
    claimIds.length
      ? supabase
          .from("worker_payouts")
          .select("id, compensation_claim_id, worker_id, amount_cents, currency, status, prepared_by, approved_at, paid_at, created_at")
          .in("compensation_claim_id", claimIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (deliverablesResult.error || payoutsResult.error) {
    return apiErrorResponse(deliverablesResult.error?.message ?? payoutsResult.error?.message, "api/admin/completed-work", 500);
  }

  const projectById = new Map((projectsResult.data ?? []).map((item) => [item.id, item]));
  const orderById = new Map((ordersResult.data ?? []).map((item) => [item.id, item]));
  const productById = new Map((productsResult.data ?? []).map((item) => [item.id, item]));
  const accountById = new Map((accountsResult.data ?? []).map((item) => [item.id, item]));
  const ruleByProject = new Map((rulesResult.data ?? []).map((item) => [item.project_id, item]));
  const claimBySubmission = new Map(
    (claimsResult.data ?? []).map((item) => [item.completion_submission_id, item])
  );
  const deliverableById = new Map(
    (deliverablesResult.data ?? [])
      .filter((item) => !item.deleted_at)
      .map((item) => [item.id, item])
  );
  const linksBySubmission = new Map<string, Array<NonNullable<ReturnType<typeof deliverableById.get>>>>();
  for (const link of linksResult.data ?? []) {
    const deliverable = deliverableById.get(link.deliverable_id);
    if (deliverable) {
      linksBySubmission.set(link.submission_id, [
        ...(linksBySubmission.get(link.submission_id) ?? []),
        deliverable,
      ]);
    }
  }
  const payoutByClaim = new Map(
    (payoutsResult.data ?? []).map((item) => [item.compensation_claim_id, item])
  );
  const invoicePaid = new Set(
    (invoicesResult.data ?? [])
      .filter((item) => item.status === "PAID")
      .map((item) => item.order_id)
  );
  const walletPaid = new Set((walletPaymentsResult.data ?? []).map((item) => item.order_id));
  const reviewsBySubmission = new Map<string, typeof reviewsResult.data>();
  const historyBySubmission = new Map<string, typeof historyResult.data>();
  for (const review of reviewsResult.data ?? []) {
    reviewsBySubmission.set(review.submission_id, [
      ...(reviewsBySubmission.get(review.submission_id) ?? []),
      review,
    ]);
  }
  for (const entry of historyResult.data ?? []) {
    historyBySubmission.set(entry.submission_id, [
      ...(historyBySubmission.get(entry.submission_id) ?? []),
      entry,
    ]);
  }

  return NextResponse.json({
    submissions: submissions.map((item) => {
      const project = projectById.get(item.project_id) ?? null;
      const order = orderById.get(item.order_id) ?? null;
      const claim = claimBySubmission.get(item.id) ?? null;
      return {
        ...item,
        project,
        order,
        product: productById.get(item.product_id) ?? null,
        customer: accountById.get(item.customer_id) ?? null,
        worker: accountById.get(item.worker_id) ?? null,
        compensation: ruleByProject.get(item.project_id) ?? null,
        claim,
        payout: claim ? payoutByClaim.get(claim.id) ?? null : null,
        paymentStatus:
          invoicePaid.has(item.order_id) && walletPaid.has(item.order_id)
            ? "VERIFIED"
            : "NOT_VERIFIED",
        deliverables: linksBySubmission.get(item.id) ?? [],
        reviews: reviewsBySubmission.get(item.id) ?? [],
        history: historyBySubmission.get(item.id) ?? [],
      };
    }),
  });
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await authorizeSuperAdmin();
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
      { error: parsed.error.issues[0]?.message ?? "Invalid completion decision." },
      { status: 400 }
    );
  }
  if (
    parsed.data.action === "REVIEW" &&
    ["REVISION_REQUIRED", "REJECTED"].includes(parsed.data.decision) &&
    parsed.data.reason.trim().length < 3
  ) {
    return NextResponse.json(
      { error: "A reason is required for revisions and rejection." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { error } =
    parsed.data.action === "APPROVE_COMPENSATION"
      ? await supabase.rpc("approve_project_compensation_rule", {
          p_project_id: parsed.data.projectId,
          p_actor_id: decision.context.userId,
        })
      : parsed.data.action === "APPROVE_PAYOUT"
        ? await supabase.rpc("approve_worker_payout", {
            p_payout_id: parsed.data.payoutId,
            p_actor_id: decision.context.userId,
            p_reason: parsed.data.reason,
          })
        : await supabase.rpc("review_project_completion", {
            p_submission_id: parsed.data.submissionId,
            p_actor_id: decision.context.userId,
            p_decision: parsed.data.decision,
            p_reason: parsed.data.reason,
          });
  if (error) {
    return apiErrorResponse(error, "api/admin/completed-work", 409);
  }
  return NextResponse.json({ ok: true });
}
