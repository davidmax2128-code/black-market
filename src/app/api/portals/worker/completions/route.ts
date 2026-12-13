import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  MAX_COMPLETION_DELIVERABLES,
  MAX_PROJECT_DELIVERABLE_SIZE_BYTES,
  safeProjectDeliverableName,
  validateProjectDeliverable,
} from "@/lib/projects/deliverable-files";

const MAX_TOTAL_UPLOAD_BYTES = MAX_PROJECT_DELIVERABLE_SIZE_BYTES;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface UploadedDeliverable {
  id: string;
  filePath: string;
}

async function cleanupUploadedFiles(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  uploaded: UploadedDeliverable[]
): Promise<string | null> {
  if (!uploaded.length) return null;

  const { error: rowError } = await supabase
    .from("worker_deliverables")
    .delete()
    .in("id", uploaded.map((item) => item.id));
  const { error: storageError } = await supabase.storage
    .from("nexora-project-files")
    .remove(uploaded.map((item) => item.filePath));

  const failures = [
    rowError ? `database cleanup failed: ${rowError.message}` : null,
    storageError ? `file cleanup failed: ${storageError.message}` : null,
  ].filter(Boolean);
  return failures.length ? failures.join("; ") : null;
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
  const { data: submissions, error } = await supabase
    .from("project_completion_submissions")
    .select(
      "id, project_id, order_id, product_id, project_title_snapshot, service_name_snapshot, completion_date, completion_description, tasks_completed, final_notes, status, attempt_number, previous_submission_id, submitted_at, reviewed_at, review_reason, delivered_at, closed_at"
    )
    .eq("worker_id", decision.context.userId)
    .order("submitted_at", { ascending: false });
  if (error) {
    return NextResponse.json(
      { error: "Could not load your completion submissions." },
      { status: 500 }
    );
  }
  const projectIds = [...new Set((submissions ?? []).map((item) => item.project_id))];
  const submissionIds = (submissions ?? []).map((item) => item.id);
  const [rulesResult, claimsResult, linksResult] = await Promise.all([
    projectIds.length
      ? supabase
          .from("worker_compensation_rules")
          .select("project_id, compensation_model, amount_cents, currency, terms, approved_by")
          .in("project_id", projectIds)
          .eq("worker_id", decision.context.userId)
          .eq("active", true)
      : Promise.resolve({ data: [], error: null }),
    submissionIds.length
      ? supabase
          .from("worker_compensation_claims")
          .select("id, completion_submission_id, amount_cents, currency, status, submitted_at, verified_by, approved_by, paid_at")
          .in("completion_submission_id", submissionIds)
          .eq("worker_id", decision.context.userId)
      : Promise.resolve({ data: [], error: null }),
    submissionIds.length
      ? supabase
          .from("project_completion_submission_deliverables")
          .select("submission_id, deliverable_id")
          .in("submission_id", submissionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (rulesResult.error || claimsResult.error || linksResult.error) {
    return NextResponse.json(
      { error: "Could not load completion compensation records." },
      { status: 500 }
    );
  }
  const claimIds = (claimsResult.data ?? []).map((claim) => claim.id);
  const deliverableIds = (linksResult.data ?? []).map((item) => item.deliverable_id);
  const { data: deliverables, error: deliverablesError } = deliverableIds.length
    ? await supabase
        .from("worker_deliverables")
        .select("id, file_name, review_status, version_number, submitted_at")
        .in("id", deliverableIds)
    : { data: [], error: null };
  if (deliverablesError) {
    return NextResponse.json(
      { error: "Could not load submitted deliverables." },
      { status: 500 }
    );
  }
  const { data: payouts, error: payoutsError } = claimIds.length
    ? await supabase
        .from("worker_payouts")
        .select("id, compensation_claim_id, amount_cents, currency, status, created_at, paid_at")
        .in("compensation_claim_id", claimIds)
        .eq("worker_id", decision.context.userId)
    : { data: [], error: null };
  if (payoutsError) {
    return NextResponse.json(
      { error: "Could not load your payout status." },
      { status: 500 }
    );
  }

  const rules = new Map((rulesResult.data ?? []).map((item) => [item.project_id, item]));
  const claims = new Map(
    (claimsResult.data ?? []).map((item) => [item.completion_submission_id, item])
  );
  const payoutByClaim = new Map(
    (payouts ?? []).map((item) => [item.compensation_claim_id, item])
  );
  const deliverableById = new Map((deliverables ?? []).map((item) => [item.id, item]));
  const deliverablesBySubmission = new Map<
    string,
    Array<{
      id: string;
      file_name: string;
      review_status: string;
      version_number: number;
      submitted_at: string;
    }>
  >();
  for (const link of linksResult.data ?? []) {
    const deliverable = deliverableById.get(link.deliverable_id);
    if (deliverable) {
      deliverablesBySubmission.set(link.submission_id, [
        ...(deliverablesBySubmission.get(link.submission_id) ?? []),
        deliverable,
      ]);
    }
  }

  return NextResponse.json({
    submissions: (submissions ?? []).map((submission) => {
      const claim = claims.get(submission.id) ?? null;
      return {
        ...submission,
        compensation: rules.get(submission.project_id) ?? null,
        claim,
        payout: claim ? payoutByClaim.get(claim.id) ?? null : null,
        deliverables: deliverablesBySubmission.get(submission.id) ?? [],
      };
    }),
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "worker:upload_deliverable",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart completion submission." }, { status: 400 });
  }

  const projectId = formData.get("projectId");
  const idempotencyKey = formData.get("idempotencyKey");
  const completionDate = formData.get("completionDate");
  const completionDescription = formData.get("completionDescription");
  const tasksCompleted = formData.get("tasksCompleted");
  const finalNotes = formData.get("finalNotes");
  const taskIdsValue = formData.get("completedTaskIds");
  const files = formData.getAll("files");
  if (
    typeof projectId !== "string" ||
    !UUID_PATTERN.test(projectId) ||
    typeof idempotencyKey !== "string" ||
    !UUID_PATTERN.test(idempotencyKey) ||
    typeof completionDate !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(completionDate) ||
    typeof completionDescription !== "string" ||
    completionDescription.trim().length < 10 ||
    completionDescription.trim().length > 4000 ||
    typeof tasksCompleted !== "string" ||
    tasksCompleted.trim().length < 3 ||
    tasksCompleted.trim().length > 4000 ||
    (finalNotes !== null &&
      (typeof finalNotes !== "string" || finalNotes.length > 4000)) ||
    typeof taskIdsValue !== "string" ||
    files.length < 1 ||
    files.length > MAX_COMPLETION_DELIVERABLES ||
    !files.every((file): file is File => file instanceof File)
  ) {
    return NextResponse.json(
      { error: "Project, completion details, tasks, idempotency key, or deliverables are invalid." },
      { status: 400 }
    );
  }

  let completedTaskIds: string[];
  try {
    const parsedTaskIds: unknown = JSON.parse(taskIdsValue);
    if (
      !Array.isArray(parsedTaskIds) ||
      parsedTaskIds.length < 1 ||
      parsedTaskIds.length > 100 ||
      !parsedTaskIds.every(
        (id): id is string => typeof id === "string" && UUID_PATTERN.test(id)
      ) ||
      new Set(parsedTaskIds).size !== parsedTaskIds.length
    ) {
      throw new Error("invalid task ids");
    }
    completedTaskIds = parsedTaskIds;
  } catch {
    return NextResponse.json(
      { error: "Select one or more valid assigned tasks as completed." },
      { status: 400 }
    );
  }

  const parsedDate = new Date(`${completionDate}T00:00:00.000Z`);
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== completionDate ||
    parsedDate.getTime() > Date.now()
  ) {
    return NextResponse.json(
      { error: "Completion date must be a valid date no later than today." },
      { status: 400 }
    );
  }

  let totalBytes = 0;
  const preparedFiles: Array<{
    file: File;
    bytes: Buffer;
    digest: string;
    safeName: string;
  }> = [];
  for (const file of files) {
    const validationError = validateProjectDeliverable(file);
    if (validationError) {
      return NextResponse.json(
        { error: validationError },
        { status: file.size === 0 || file.size > MAX_PROJECT_DELIVERABLE_SIZE_BYTES ? 400 : 415 }
      );
    }
    totalBytes += file.size;
    if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "Completion deliverables may not exceed 100 MB total." },
        { status: 413 }
      );
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    preparedFiles.push({
      file,
      bytes,
      digest: createHash("sha256").update(bytes).digest("hex"),
      safeName: safeProjectDeliverableName(file.name),
    });
  }

  const payloadDigest = createHash("sha256")
    .update(
      JSON.stringify({
        projectId,
        completionDate,
        completionDescription: completionDescription.trim(),
        tasksCompleted: tasksCompleted.trim(),
        completedTaskIds: [...completedTaskIds].sort(),
        finalNotes: typeof finalNotes === "string" ? finalNotes.trim() : "",
        files: preparedFiles.map(({ file, digest, safeName }) => ({
          name: safeName,
          contentType: file.type,
          size: file.size,
          digest,
        })),
      })
    )
    .digest("hex");

  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, status, created_at")
    .eq("id", projectId)
    .eq("assigned_worker_id", decision.context.userId)
    .maybeSingle();
  if (projectError) {
    return NextResponse.json({ error: projectError.message }, { status: 500 });
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }
  if (!["ASSIGNED", "IN_PROGRESS", "IN_REVIEW"].includes(project.status)) {
    return NextResponse.json(
      { error: "This project is not accepting a completion submission." },
      { status: 409 }
    );
  }
  if (completionDate < project.created_at.slice(0, 10)) {
    return NextResponse.json(
      { error: "Completion date cannot be before the project was created." },
      { status: 400 }
    );
  }

  const { data: existingSubmission, error: existingError } = await supabase
    .from("project_completion_submissions")
    .select("id, status, payload_digest")
    .eq("worker_id", decision.context.userId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existingError) {
    return NextResponse.json({ error: existingError.message }, { status: 500 });
  }
  if (existingSubmission) {
    if (existingSubmission.payload_digest !== payloadDigest) {
      return NextResponse.json(
        { error: "This idempotency key was already used for a different submission." },
        { status: 409 }
      );
    }
    return NextResponse.json({
      submission: {
        id: existingSubmission.id,
        status: existingSubmission.status,
      },
    });
  }

  const uploaded: UploadedDeliverable[] = [];
  for (const prepared of preparedFiles) {
    const deliverableKey =
      `completion:${projectId}:${prepared.safeName.toLocaleLowerCase()}`;
    const { data: priorVersion, error: priorError } = await supabase
      .from("worker_deliverables")
      .select("id, version_number")
      .eq("project_id", projectId)
      .eq("worker_id", decision.context.userId)
      .eq("deliverable_key", deliverableKey)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (priorError) {
      const cleanupError = await cleanupUploadedFiles(supabase, uploaded);
      return NextResponse.json(
        { error: cleanupError ? `${priorError.message}; ${cleanupError}` : priorError.message },
        { status: 500 }
      );
    }

    const versionNumber = (priorVersion?.version_number ?? 0) + 1;
    const filePath =
      `projects/${projectId}/deliverables/v${versionNumber}-${randomUUID()}-${prepared.safeName}`;
    const { error: uploadError } = await supabase.storage
      .from("nexora-project-files")
      .upload(filePath, prepared.bytes, {
        contentType: prepared.file.type,
        cacheControl: "private, max-age=0",
        upsert: false,
      });
    if (uploadError) {
      const cleanupError = await cleanupUploadedFiles(supabase, uploaded);
      return NextResponse.json(
        { error: cleanupError ? `${uploadError.message}; ${cleanupError}` : uploadError.message },
        { status: 500 }
      );
    }

    const { data: deliverable, error: insertError } = await supabase
      .from("worker_deliverables")
      .insert({
        project_id: projectId,
        worker_id: decision.context.userId,
        file_path: filePath,
        file_name: prepared.safeName,
        content_type: prepared.file.type,
        file_size_bytes: prepared.file.size,
        sha256: prepared.digest,
        deliverable_key: deliverableKey,
        version_number: versionNumber,
        previous_version_id: priorVersion?.id ?? null,
        summary: completionDescription.trim(),
        review_status: "AWAITING_REVIEW",
      })
      .select("id")
      .single();
    if (insertError) {
      const { error: fileCleanupError } = await supabase.storage
        .from("nexora-project-files")
        .remove([filePath]);
      const cleanupError = await cleanupUploadedFiles(supabase, uploaded);
      const details = [
        fileCleanupError ? `current file cleanup failed: ${fileCleanupError.message}` : null,
        cleanupError,
      ].filter(Boolean);
      return NextResponse.json(
        { error: [insertError.message, ...details].join("; ") },
        { status: 500 }
      );
    }

    uploaded.push({ id: deliverable.id, filePath });
    const { error: scanError } = await supabase
      .from("project_file_scan_status")
      .insert({
        deliverable_id: deliverable.id,
        status: "NOT_CONFIGURED",
        scan_message: "No malware scanning provider is configured; Admin review is required.",
      });
    if (scanError) {
      const cleanupError = await cleanupUploadedFiles(supabase, uploaded);
      return NextResponse.json(
        { error: cleanupError ? `${scanError.message}; ${cleanupError}` : scanError.message },
        { status: 500 }
      );
    }
  }

  const { data: submissionId, error: submitError } = await supabase.rpc(
    "submit_project_completion",
    {
      p_project_id: projectId,
      p_worker_id: decision.context.userId,
      p_idempotency_key: idempotencyKey,
      p_payload_digest: payloadDigest,
      p_completion_date: completionDate,
      p_completion_description: completionDescription.trim(),
      p_tasks_completed: tasksCompleted.trim(),
      p_completed_task_ids: completedTaskIds,
      p_final_notes: typeof finalNotes === "string" ? finalNotes.trim() : "",
      p_deliverable_ids: uploaded.map((item) => item.id),
    }
  );
  if (submitError) {
    const cleanupError = await cleanupUploadedFiles(supabase, uploaded);
    return NextResponse.json(
      { error: cleanupError ? `${submitError.message}; ${cleanupError}` : submitError.message },
      { status: 409 }
    );
  }

  const { data: linkedFiles, error: linksError } = await supabase
    .from("project_completion_submission_deliverables")
    .select("deliverable_id")
    .eq("submission_id", submissionId);
  if (linksError) {
    return NextResponse.json(
      { error: `Submission ${submissionId} was saved, but its file links could not be verified: ${linksError.message}` },
      { status: 500 }
    );
  }
  const linkedIds = new Set((linkedFiles ?? []).map((item) => item.deliverable_id));
  if (!uploaded.every((item) => linkedIds.has(item.id))) {
    const cleanupError = await cleanupUploadedFiles(supabase, uploaded);
    if (cleanupError) {
      return NextResponse.json(
        { error: `A duplicate submission was saved, but duplicate files could not be removed: ${cleanupError}` },
        { status: 500 }
      );
    }
  }

  return NextResponse.json(
    { submission: { id: submissionId, status: "SUBMITTED" } },
    { status: 201 }
  );
}
