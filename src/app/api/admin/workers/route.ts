import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const workerUpdateSchema = z.object({
  targetUserId: z.string().uuid(),
  department: z.string().trim().min(1).max(80).optional(),
  jobTitle: z.string().trim().min(1).max(80).optional(),
  employmentStatus: z.enum(["ACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"]).optional(),
}).refine(
  (value) =>
    value.department !== undefined ||
    value.jobTitle !== undefined ||
    value.employmentStatus !== undefined,
  { message: "At least one permitted employee field must be provided." }
);

export async function GET() {
  const decision = await requireApiAuth({
    portal: "ADMIN",
    requiredPermission: "portal:security",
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

  const [
    profilesResult,
    employeesResult,
    contactsResult,
    requestsResult,
    historyResult,
    projectsResult,
    tasksResult,
    completionsResult,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, full_name, avatar_url, account_status, created_at")
      .in("id", workerIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("employee_profiles")
      .select("user_id, employee_code, department, job_title, employment_status, hired_at")
      .in("user_id", workerIds),
    supabase
      .from("employee_contact_details")
      .select("worker_id, phone_number, phone_verified_at, phone_submitted_at")
      .in("worker_id", workerIds),
    supabase
      .from("employee_phone_verification_requests")
      .select("id, worker_id, phone_number, status, expires_at, created_at")
      .in("worker_id", workerIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("employee_profile_change_history")
      .select("id, worker_id, field_name, old_value, new_value, created_at")
      .in("worker_id", workerIds)
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("worker_projects")
      .select("id, assigned_worker_id, status")
      .in("assigned_worker_id", workerIds),
    supabase
      .from("project_tasks")
      .select("id, assigned_worker_id, status")
      .in("assigned_worker_id", workerIds),
    supabase
      .from("project_completion_submissions")
      .select("id, worker_id, status")
      .in("worker_id", workerIds),
  ]);
  if (
    profilesResult.error ||
    employeesResult.error ||
    contactsResult.error ||
    requestsResult.error ||
    historyResult.error ||
    projectsResult.error ||
    tasksResult.error ||
    completionsResult.error
  ) {
    return NextResponse.json({ error: "Could not load worker directory records." }, { status: 500 });
  }

  const employees = new Map((employeesResult.data ?? []).map((row) => [row.user_id, row]));
  const contacts = new Map((contactsResult.data ?? []).map((row) => [row.worker_id, row]));
  const latestRequests = new Map<string, NonNullable<typeof requestsResult.data>[number]>();
  const historyByWorker = new Map<string, NonNullable<typeof historyResult.data>>();
  const projectsByWorker = new Map<string, NonNullable<typeof projectsResult.data>>();
  const tasksByWorker = new Map<string, NonNullable<typeof tasksResult.data>>();
  const completionsByWorker = new Map<string, NonNullable<typeof completionsResult.data>>();
  for (const request of requestsResult.data ?? []) {
    if (!latestRequests.has(request.worker_id)) latestRequests.set(request.worker_id, request);
  }
  for (const change of historyResult.data ?? []) {
    const history = historyByWorker.get(change.worker_id) ?? [];
    history.push(change);
    historyByWorker.set(change.worker_id, history);
  }
  for (const project of projectsResult.data ?? []) {
    if (!project.assigned_worker_id) continue;
    const projects = projectsByWorker.get(project.assigned_worker_id) ?? [];
    projects.push(project);
    projectsByWorker.set(project.assigned_worker_id, projects);
  }
  for (const task of tasksResult.data ?? []) {
    if (!task.assigned_worker_id) continue;
    const tasks = tasksByWorker.get(task.assigned_worker_id) ?? [];
    tasks.push(task);
    tasksByWorker.set(task.assigned_worker_id, tasks);
  }
  for (const completion of completionsResult.data ?? []) {
    const completions = completionsByWorker.get(completion.worker_id) ?? [];
    completions.push(completion);
    completionsByWorker.set(completion.worker_id, completions);
  }

  const workers = (profilesResult.data ?? []).map((profile) => {
    const employee = employees.get(profile.id);
    const contact = contacts.get(profile.id);
    const verification = latestRequests.get(profile.id);
    const projects = projectsByWorker.get(profile.id) ?? [];
    const tasks = tasksByWorker.get(profile.id) ?? [];
    const completions = completionsByWorker.get(profile.id) ?? [];
    return {
      ...profile,
      employee: employee ?? null,
      phone: {
        verifiedNumber:
          contact?.phone_number && contact.phone_verified_at
            ? contact.phone_number
            : null,
        verifiedAt: contact?.phone_verified_at ?? null,
        submittedAt: contact?.phone_submitted_at ?? null,
        pendingNumber:
          verification && ["PENDING", "PROVIDER_UNCONFIGURED"].includes(verification.status)
            ? verification.phone_number
            : null,
        status: contact?.phone_verified_at
          ? "VERIFIED"
          : verification?.status ?? (contact?.phone_submitted_at ? "UNVERIFIED" : "NOT_PROVIDED"),
      },
      contactHistory: historyByWorker.get(profile.id) ?? [],
      work: {
        projectCount: projects.length,
        activeProjectCount: projects.filter((row) => !["COMPLETED", "CANCELLED"].includes(row.status)).length,
        completedProjectCount: projects.filter((row) => row.status === "COMPLETED").length,
        taskCount: tasks.length,
        completedTaskCount: tasks.filter((row) => row.status === "COMPLETED").length,
        completionSubmissionCount: completions.length,
        approvedCompletionCount: completions.filter((row) =>
          ["APPROVED", "DELIVERED", "CLOSED"].includes(row.status)
        ).length,
      },
    };
  });

  return NextResponse.json(
    { workers },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await requireApiAuth({
    portal: "ADMIN",
    requiredPermission: "portal:security",
    requireRecentMfa: true,
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = workerUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid worker update." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const { error } = await supabase.rpc("update_worker_employee_details", {
    p_actor_id: decision.context.userId,
    p_worker_id: parsed.data.targetUserId,
    p_department: parsed.data.department ?? null,
    p_job_title: parsed.data.jobTitle ?? null,
    p_employment_status: parsed.data.employmentStatus ?? null,
    p_ip_address: ipAddress,
    p_user_agent: userAgent,
  });
  if (error) {
    return NextResponse.json(
      { error: "Could not update worker details. Verify the account and recent MFA status." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true });
}
