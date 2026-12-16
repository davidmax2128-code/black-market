import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { apiErrorResponse } from "@/lib/api/error-response";
import { fetchAllPages } from "@/lib/finance/fetch-all-pages";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const WORKER_ID_BATCH_SIZE = 100;

interface WorkerProfile {
  id: string;
  email: string;
  full_name: string;
  account_status: string;
}

interface EmployeeProfile {
  user_id: string;
  employee_code: string;
  department: string;
  job_title: string;
  employment_status: string;
  hired_at: string;
}

interface EmployeeContact {
  worker_id: string;
  phone_number: string | null;
  phone_verified_at: string | null;
}

interface CompensationClaim {
  id: string;
  worker_id: string;
  project_id: string;
  amount_cents: number;
  currency: string;
  status: string;
  submitted_at: string;
  paid_at: string | null;
}

interface WorkerPayout {
  id: string;
  worker_id: string;
  amount_cents: number;
  currency: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}

function chunk<T>(values: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    batches.push(values.slice(index, index + size));
  }
  return batches;
}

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
  const roleRowsResult = await fetchAllPages((from, to) =>
    supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "WORKER")
      .order("assigned_at", { ascending: false })
      .order("user_id", { ascending: true })
      .range(from, to)
  );
  if (roleRowsResult.error) {
    return apiErrorResponse(roleRowsResult.error, "finance.workers.roles");
  }

  const workerIds = (roleRowsResult.data ?? []).map((row) => row.user_id);
  if (!workerIds.length) return NextResponse.json({ workers: [] });

  const profiles: WorkerProfile[] = [];
  const employees: EmployeeProfile[] = [];
  const contacts: EmployeeContact[] = [];
  const claims: CompensationClaim[] = [];
  const payouts: WorkerPayout[] = [];

  for (const workerIdBatch of chunk(workerIds, WORKER_ID_BATCH_SIZE)) {
    const [profilesResult, employeesResult, contactsResult, claimsResult, payoutsResult] =
      await Promise.all([
        fetchAllPages((from, to) =>
          supabase
            .from("profiles")
            .select("id, email, full_name, account_status")
            .in("id", workerIdBatch)
            .order("full_name", { ascending: true })
            .range(from, to)
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("employee_profiles")
            .select("user_id, employee_code, department, job_title, employment_status, hired_at")
            .in("user_id", workerIdBatch)
            .range(from, to)
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("employee_contact_details")
            .select("worker_id, phone_number, phone_verified_at")
            .in("worker_id", workerIdBatch)
            .range(from, to)
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("worker_compensation_claims")
            .select("id, worker_id, project_id, amount_cents, currency, status, submitted_at, paid_at")
            .in("worker_id", workerIdBatch)
            .order("submitted_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to)
        ),
        fetchAllPages((from, to) =>
          supabase
            .from("worker_payouts")
            .select("id, worker_id, amount_cents, currency, status, paid_at, created_at")
            .in("worker_id", workerIdBatch)
            .order("created_at", { ascending: false })
            .order("id", { ascending: true })
            .range(from, to)
        ),
      ]);

    const queryError = [
      profilesResult.error,
      employeesResult.error,
      contactsResult.error,
      claimsResult.error,
      payoutsResult.error,
    ].find(Boolean);
    if (queryError) {
      return apiErrorResponse(queryError, "finance.workers.records");
    }

    profiles.push(...(profilesResult.data ?? []));
    employees.push(...(employeesResult.data ?? []));
    contacts.push(...(contactsResult.data ?? []));
    claims.push(...(claimsResult.data ?? []));
    payouts.push(...(payoutsResult.data ?? []));
  }

  const employeesByWorker = new Map(employees.map((row) => [row.user_id, row]));
  const contactsByWorker = new Map(contacts.map((row) => [row.worker_id, row]));
  const claimsByWorker = new Map<string, typeof claims>();
  const payoutsByWorker = new Map<string, typeof payouts>();
  for (const claim of claims) {
    const workerClaims = claimsByWorker.get(claim.worker_id) ?? [];
    workerClaims.push(claim);
    claimsByWorker.set(claim.worker_id, workerClaims);
  }
  for (const payout of payouts) {
    const workerPayouts = payoutsByWorker.get(payout.worker_id) ?? [];
    workerPayouts.push(payout);
    payoutsByWorker.set(payout.worker_id, workerPayouts);
  }
  const workers = profiles.map((profile) => {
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
    const contact = contactsByWorker.get(profile.id);

    return {
      ...profile,
      employee: employeesByWorker.get(profile.id) ?? null,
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
      claims,
      payouts,
    };
  });

  return NextResponse.json(
    { workers },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
