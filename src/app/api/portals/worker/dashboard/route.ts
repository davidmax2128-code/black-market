import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { apiErrorResponse } from "@/lib/api/error-response";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

interface WorkerDashboardTaskRow {
  id: string;
  title: string;
  status: string;
  deadline: string | null;
  completed_at: string | null;
  worker_projects: {
    assigned_worker_id: string;
    archived_at: string | null;
  };
}

interface WorkerDashboardDeliverableRow {
  id: string;
  file_name: string;
  summary: string;
  review_status: string;
  submitted_at: string;
  worker_projects: {
    assigned_worker_id: string;
    archived_at: string | null;
  };
}

export async function GET() {
  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "worker:view_assigned_projects",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const workerId = decision.context.userId;
  const [
    projectsResult,
    tasksResult,
    deliverablesResult,
    approvedDeliverablesResult,
    submissionsResult,
    notificationsResult,
    contactResult,
  ] = await Promise.all([
    supabase
      .from("worker_projects")
      .select("id, title, status, deadline")
      .eq("assigned_worker_id", workerId)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("project_tasks")
      .select(
        "id, title, status, deadline, completed_at, worker_projects!inner(assigned_worker_id, archived_at)"
      )
      .eq("assigned_worker_id", workerId)
      .eq("worker_projects.assigned_worker_id", workerId)
      .is("worker_projects.archived_at", null)
      .order("deadline", { ascending: true, nullsFirst: false })
      .returns<WorkerDashboardTaskRow[]>(),
    supabase
      .from("worker_deliverables")
      .select(
        "id, file_name, summary, review_status, submitted_at, worker_projects!inner(assigned_worker_id, archived_at)"
      )
      .eq("worker_id", workerId)
      .eq("worker_projects.assigned_worker_id", workerId)
      .is("worker_projects.archived_at", null)
      .order("submitted_at", { ascending: false })
      .limit(5)
      .returns<WorkerDashboardDeliverableRow[]>(),
    supabase
      .from("worker_deliverables")
      .select("id, worker_projects!inner(assigned_worker_id, archived_at)", {
        count: "exact",
        head: true,
      })
      .eq("worker_id", workerId)
      .eq("worker_projects.assigned_worker_id", workerId)
      .is("worker_projects.archived_at", null)
      .eq("review_status", "APPROVED"),
    supabase
      .from("project_completion_submissions")
      .select("id, status")
      .eq("worker_id", workerId),
    supabase
      .from("project_notifications")
      .select("id, title, body, read_at, created_at")
      .eq("recipient_id", workerId)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase
      .from("employee_contact_details")
      .select("phone_number")
      .eq("worker_id", workerId)
      .maybeSingle(),
  ]);

  const initialError =
    projectsResult.error ??
    tasksResult.error ??
    deliverablesResult.error ??
    approvedDeliverablesResult.error ??
    submissionsResult.error ??
    notificationsResult.error;
  if (initialError) {
    return apiErrorResponse(initialError, "api/portals/worker/dashboard");
  }
  if (contactResult.error) {
    console.error(
      "[api/portals/worker/dashboard] Could not load worker contact status.",
      contactResult.error
    );
  }

  const projects = projectsResult.data ?? [];
  const projectIds = projects.map((project) => project.id);
  const submissionIds = (submissionsResult.data ?? []).map((submission) => submission.id);
  const [activityResult, messagesResult, claimsResult] = await Promise.all([
    projectIds.length
      ? supabase
          .from("worker_activity_logs")
          .select("id, project_id, action, created_at")
          .in("project_id", projectIds)
          .order("created_at", { ascending: false })
          .limit(30)
      : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase
          .from("project_messages")
          .select("id, project_id, sender_id, body, created_at")
          .in("project_id", projectIds)
          .in("message_type", ["CUSTOMER", "ADMIN_WORKER"])
          .order("created_at", { ascending: false })
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    submissionIds.length
      ? supabase
          .from("worker_compensation_claims")
          .select("id, completion_submission_id, amount_cents, status")
          .eq("worker_id", workerId)
          .in("completion_submission_id", submissionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const secondError =
    activityResult.error ?? messagesResult.error ?? claimsResult.error;
  if (secondError) {
    return apiErrorResponse(secondError, "api/portals/worker/dashboard");
  }

  const claims = claimsResult.data ?? [];
  const claimIds = claims.map((claim) => claim.id);
  const senderIds = [...new Set((messagesResult.data ?? []).map((message) => message.sender_id))];
  const [payoutsResult, sendersResult] = await Promise.all([
    claimIds.length
      ? supabase
          .from("worker_payouts")
          .select("compensation_claim_id, amount_cents, status, paid_at")
          .eq("worker_id", workerId)
          .in("compensation_claim_id", claimIds)
      : Promise.resolve({ data: [], error: null }),
    senderIds.length
      ? supabase.from("profiles").select("id, full_name").in("id", senderIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const finalError = payoutsResult.error ?? sendersResult.error;
  if (finalError) {
    return apiErrorResponse(finalError, "api/portals/worker/dashboard");
  }

  const projectMap = new Map(projects.map((project) => [project.id, project.title]));
  const claimMap = new Map(
    claims.map((claim) => [claim.completion_submission_id, claim])
  );
  const payoutMap = new Map(
    (payoutsResult.data ?? []).map((payout) => [payout.compensation_claim_id, payout])
  );
  const senderMap = new Map(
    (sendersResult.data ?? []).map((sender) => [sender.id, sender])
  );

  return NextResponse.json(
    {
      projects,
      tasks: (tasksResult.data ?? []).map(
        ({ id, title, status, deadline, completed_at }) => ({
          id,
          title,
          status,
          deadline,
          completed_at,
        })
      ),
      deliverables: (deliverablesResult.data ?? []).map(
        ({ id, file_name, summary, review_status, submitted_at }) => ({
          id,
          file_name,
          summary,
          review_status,
          submitted_at,
        })
      ),
      approvedDeliverableCount: approvedDeliverablesResult.count ?? 0,
      completions: (submissionsResult.data ?? []).map((submission) => {
        const claim = claimMap.get(submission.id) ?? null;
        return {
          ...submission,
          claim,
          payout: claim ? payoutMap.get(claim.id) ?? null : null,
        };
      }),
      notifications: notificationsResult.data ?? [],
      activity: (activityResult.data ?? []).map((item) => ({
        ...item,
        projectTitle: projectMap.get(item.project_id) ?? "Project",
      })),
      messages: (messagesResult.data ?? [])
        .map((message) => ({
          ...message,
          sender: senderMap.get(message.sender_id) ?? null,
          project: { title: projectMap.get(message.project_id) ?? "Assigned project" },
        }))
        .reverse(),
      contactStatus: { saved: Boolean(contactResult.data?.phone_number) },
      contactError: contactResult.error ? "Could not load worker contact status." : null,
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
