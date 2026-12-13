import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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
  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "WORKER")
    .order("assigned_at", { ascending: false })
    .limit(1000);
  if (roleError) {
    return NextResponse.json({ error: "Could not load the worker directory." }, { status: 500 });
  }

  const workerIds = (roleRows ?? []).map((row) => row.user_id);
  if (!workerIds.length) return NextResponse.json({ workers: [] });

  const [profilesResult, employeesResult, contactsResult, claimsResult, payoutsResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, full_name, account_status")
        .in("id", workerIds)
        .order("full_name", { ascending: true }),
      supabase
        .from("employee_profiles")
        .select("user_id, employee_code, department, job_title, employment_status, hired_at")
        .in("user_id", workerIds),
      supabase
        .from("employee_contact_details")
        .select("worker_id, phone_number, phone_verified_at")
        .in("worker_id", workerIds),
      supabase
        .from("worker_compensation_claims")
        .select("id, worker_id, project_id, amount_cents, currency, status, submitted_at, paid_at")
        .in("worker_id", workerIds)
        .order("submitted_at", { ascending: false })
        .limit(5000),
      supabase
        .from("worker_payouts")
        .select("id, worker_id, amount_cents, currency, status, paid_at, created_at")
        .in("worker_id", workerIds)
        .order("created_at", { ascending: false })
        .limit(5000),
    ]);

  if (
    profilesResult.error ||
    employeesResult.error ||
    contactsResult.error ||
    claimsResult.error ||
    payoutsResult.error
  ) {
    return NextResponse.json({ error: "Could not load worker finance records." }, { status: 500 });
  }

  const employees = new Map((employeesResult.data ?? []).map((row) => [row.user_id, row]));
  const contacts = new Map((contactsResult.data ?? []).map((row) => [row.worker_id, row]));
  const claimsByWorker = new Map<string, NonNullable<typeof claimsResult.data>>();
  const payoutsByWorker = new Map<string, NonNullable<typeof payoutsResult.data>>();
  for (const claim of claimsResult.data ?? []) {
    const workerClaims = claimsByWorker.get(claim.worker_id) ?? [];
    workerClaims.push(claim);
    claimsByWorker.set(claim.worker_id, workerClaims);
  }
  for (const payout of payoutsResult.data ?? []) {
    const workerPayouts = payoutsByWorker.get(payout.worker_id) ?? [];
    workerPayouts.push(payout);
    payoutsByWorker.set(payout.worker_id, workerPayouts);
  }
  const workers = (profilesResult.data ?? []).map((profile) => {
    const claims = claimsByWorker.get(profile.id) ?? [];
    const payouts = payoutsByWorker.get(profile.id) ?? [];
    const outstandingClaims = claims.filter((claim) =>
      ["VERIFIED", "AWAITING_APPROVAL", "APPROVED"].includes(claim.status)
    );
    const approvedCompensationCents = outstandingClaims.reduce(
      (sum, claim) => sum + claim.amount_cents,
      0
    ) + claims
      .filter((claim) => claim.status === "PAID")
      .reduce((sum, claim) => sum + claim.amount_cents, 0);
    const paidPayoutsCents = payouts
      .filter((payout) => payout.status === "PAID")
      .reduce((sum, payout) => sum + payout.amount_cents, 0);
    const contact = contacts.get(profile.id);

    return {
      ...profile,
      employee: employees.get(profile.id) ?? null,
      verifiedPhone:
        contact?.phone_number && contact.phone_verified_at
          ? contact.phone_number
          : null,
      phoneStatus: contact?.phone_verified_at ? "VERIFIED" : "NOT_VERIFIED",
      summary: {
        pendingClaimCount: claims.filter((claim) =>
          ["SUBMITTED", "UNDER_REVIEW"].includes(claim.status)
        ).length,
        pendingClaimAmountCents: claims
          .filter((claim) => ["SUBMITTED", "UNDER_REVIEW"].includes(claim.status))
          .reduce((sum, claim) => sum + claim.amount_cents, 0),
        approvedCompensationCents,
        paidPayoutsCents,
        outstandingCents: Math.max(0, approvedCompensationCents - paidPayoutsCents),
      },
      claims: claims.slice(0, 20),
      payouts: payouts.slice(0, 20),
    };
  });

  return NextResponse.json(
    { workers },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
