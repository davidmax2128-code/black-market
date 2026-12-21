import { apiErrorResponse } from "@/lib/api/error-response";
import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  MAX_PROJECT_DELIVERABLE_SIZE_BYTES,
  safeProjectDeliverableName,
  validateProjectDeliverable,
} from "@/lib/projects/deliverable-files";

interface WorkerProjectRow {
  id: string;
  title: string;
  project_tasks: Array<{
    id: string;
    title: string;
    assigned_worker_id: string;
  }>;
}

interface WorkerDeliverableRow {
  id: string;
  project_id: string;
  file_name: string;
  summary: string;
  review_status: string;
  version_number: number;
  submitted_at: string;
  customer_visible: boolean;
  worker_projects: { assigned_worker_id: string };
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
  const [projectsResult, deliverablesResult] = await Promise.all([
    supabase
      .from("worker_projects")
      .select("id, title, project_tasks(id, title, assigned_worker_id)")
      .eq("assigned_worker_id", decision.context.userId)
      .is("archived_at", null)
      .eq("project_tasks.assigned_worker_id", decision.context.userId)
      .order("created_at", { ascending: false })
      .returns<WorkerProjectRow[]>(),
    supabase
      .from("worker_deliverables")
      .select(
        "id, project_id, file_name, summary, review_status, version_number, submitted_at, customer_visible, worker_projects!inner(assigned_worker_id, archived_at)"
      )
      .eq("worker_id", decision.context.userId)
      .eq("worker_projects.assigned_worker_id", decision.context.userId)
      .is("worker_projects.archived_at", null)
      .order("submitted_at", { ascending: false })
      .returns<WorkerDeliverableRow[]>(),
  ]);
  if (projectsResult.error || deliverablesResult.error) {
    return apiErrorResponse(
      projectsResult.error ?? deliverablesResult.error,
      "api/portals/worker/deliverables"
    );
  }

  return NextResponse.json({
    projects: (projectsResult.data ?? []).map(({ project_tasks, ...project }) => ({
      ...project,
      tasks: project_tasks.map(({ id, title }) => ({ id, title })),
    })),
    deliverables: (deliverablesResult.data ?? []).map(
      ({
        id,
        project_id,
        file_name,
        summary,
        review_status,
        version_number,
        submitted_at,
        customer_visible,
      }) => ({
        id,
        project_id,
        file_name,
        summary,
        review_status,
        version_number,
        submitted_at,
        customer_visible,
      })
    ),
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
    return NextResponse.json({ error: "Invalid multipart upload." }, { status: 400 });
  }
  const projectId = formData.get("projectId");
  const taskId = formData.get("taskId");
  const summary = formData.get("summary");
  const file = formData.get("file");
  if (
    typeof projectId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(projectId) ||
    !(file instanceof File) ||
    (taskId !== null && typeof taskId !== "string") ||
    (summary !== null && typeof summary !== "string")
  ) {
    return NextResponse.json({ error: "Project, file, or metadata is invalid." }, { status: 400 });
  }
  const fileValidationError = validateProjectDeliverable(file);
  if (fileValidationError) {
    return NextResponse.json(
      { error: fileValidationError },
      {
        status:
          file.size === 0 || file.size > MAX_PROJECT_DELIVERABLE_SIZE_BYTES
            ? 400
            : 415,
      }
    );
  }
  if (typeof summary === "string" && summary.trim().length > 2000) {
    return NextResponse.json({ error: "Summary is too long." }, { status: 400 });
  }

  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("id", projectId)
    .eq("assigned_worker_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/worker/deliverables", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }

  let task: { id: string } | null = null;
  if (typeof taskId === "string" && taskId) {
    const { data, error } = await supabase
      .from("project_tasks")
      .select("id")
      .eq("id", taskId)
      .eq("project_id", projectId)
      .eq("assigned_worker_id", decision.context.userId)
      .maybeSingle();
    if (error) {
      return apiErrorResponse(error, "api/portals/worker/deliverables", 500);
    }
    if (!data) {
      return NextResponse.json({ error: "Task is not assigned to you." }, { status: 404 });
    }
    task = data;
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const digest = createHash("sha256").update(bytes).digest("hex");
  const deliverableKey =
    typeof taskId === "string" && taskId
      ? `task:${taskId}`
      : `file:${safeProjectDeliverableName(file.name).toLowerCase()}`;
  const { data: previousVersion, error: previousVersionError } = await supabase
    .from("worker_deliverables")
    .select("id, version_number")
    .eq("project_id", projectId)
    .eq("worker_id", decision.context.userId)
    .eq("deliverable_key", deliverableKey)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (previousVersionError) {
    return apiErrorResponse(previousVersionError, "api/portals/worker/deliverables", 500);
  }
  const versionNumber = (previousVersion?.version_number ?? 0) + 1;
  const storedName = `v${versionNumber}-${randomUUID()}-${safeProjectDeliverableName(file.name)}`;
  const filePath = `projects/${projectId}/deliverables/${storedName}`;
  const { error: uploadError } = await supabase.storage
    .from("nexora-project-files")
    .upload(filePath, bytes, {
      contentType: file.type,
      cacheControl: "private, max-age=0",
      upsert: false,
    });
  if (uploadError) {
    return apiErrorResponse(uploadError, "api/portals/worker/deliverables", 500);
  }

  const { data: deliverable, error: insertError } = await supabase
    .from("worker_deliverables")
    .insert({
      project_id: projectId,
      worker_id: decision.context.userId,
      file_path: filePath,
      file_name: safeProjectDeliverableName(file.name),
      content_type: file.type,
      file_size_bytes: file.size,
      sha256: digest,
      deliverable_key: deliverableKey,
      version_number: versionNumber,
      previous_version_id: previousVersion?.id ?? null,
      summary: typeof summary === "string" ? summary.trim() : "",
      review_status: "AWAITING_REVIEW",
    })
    .select("id, project_id, file_name, summary, review_status, version_number, submitted_at")
    .single();
  if (insertError) {
    const { error: cleanupError } = await supabase.storage
      .from("nexora-project-files")
      .remove([filePath]);
    return NextResponse.json(
      {
        error: cleanupError
          ? `${insertError.message}; uploaded file cleanup failed: ${cleanupError.message}`
          : insertError.message,
      },
      { status: 500 }
    );
  }

  const [scanResult, attachmentResult, activityResult] = await Promise.all([
    supabase.from("project_file_scan_status").insert({
      deliverable_id: deliverable.id,
      status: "NOT_CONFIGURED",
      scan_message: "No malware scanning provider is configured.",
    }),
    task
      ? supabase.from("task_attachments").insert({
          task_id: task.id,
          project_id: projectId,
          deliverable_id: deliverable.id,
          uploaded_by: decision.context.userId,
          attachment_kind: "DELIVERABLE",
        })
      : Promise.resolve({ error: null }),
    supabase.from("worker_activity_logs").insert({
      project_id: projectId,
      task_id: task?.id ?? null,
      actor_id: decision.context.userId,
      action: "DELIVERABLE_UPLOADED",
      details: { deliverable_id: deliverable.id, sha256: digest },
    }),
  ]);
  const followupError =
    scanResult.error ?? attachmentResult.error ?? activityResult.error;
  if (followupError) {
    return apiErrorResponse(followupError, "api/portals/worker/deliverables", 500);
  }

  return NextResponse.json({ deliverable }, { status: 201 });
}
