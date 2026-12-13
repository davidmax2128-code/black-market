import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type RouteContext = { params: Promise<{ projectId: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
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
  const { projectId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, order_id, customer_id, title, customer_requirements, progress_percent, status, deadline, service_name, project_category, priority, admin_instructions, customer_visible_progress, customer_visible_status, assigned_by, assigned_at, created_at")
    .eq("id", projectId)
    .eq("assigned_worker_id", decision.context.userId)
    .maybeSingle();
  if (projectError) {
    return NextResponse.json({ error: projectError.message }, { status: 500 });
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }
  const { data: customer, error: customerError } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", project.customer_id)
    .maybeSingle();
  if (customerError) {
    return NextResponse.json({ error: customerError.message }, { status: 500 });
  }
  if (!customer) {
    return NextResponse.json({ error: "Customer profile was not found." }, { status: 500 });
  }
  const [tasksResult, milestonesResult, deliverablesResult, messagesResult, requirementsResult, queueResult] =
    await Promise.all([
      supabase
        .from("project_tasks")
        .select("id, title, description, required_deliverable, admin_instructions, status, priority, deadline, submitted_at, updated_at")
        .eq("project_id", project.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("project_milestones")
        .select("id, title, position, status, customer_visible, completed_at")
        .eq("project_id", project.id)
        .order("position", { ascending: true }),
      supabase
        .from("worker_deliverables")
        .select("id, file_name, summary, review_status, version_number, submitted_at, customer_visible")
        .eq("project_id", project.id)
        .order("submitted_at", { ascending: false }),
      supabase
        .from("project_messages")
        .select("id, sender_id, message_type, body, created_at")
        .eq("project_id", project.id)
        .neq("message_type", "INTERNAL")
        .order("created_at", { ascending: true }),
      supabase
        .from("project_requirements")
        .select("service_type, service_details, customer_attachments, technical_requirements, approved_changes")
        .eq("project_id", project.id)
        .maybeSingle(),
      supabase
        .from("project_fulfillment_queue")
        .select("status")
        .eq("order_id", project.order_id)
        .maybeSingle(),
    ]);
  const failed = [
    tasksResult,
    milestonesResult,
    deliverablesResult,
    messagesResult,
    requirementsResult,
    queueResult,
  ].find((result) => result.error);
  if (failed?.error) {
    return NextResponse.json({ error: failed.error.message }, { status: 500 });
  }
  const attachments = Array.isArray(requirementsResult.data?.customer_attachments)
    ? requirementsResult.data.customer_attachments as Array<{
        fileId: string;
        fileName: string;
        filePath: string;
        kind: string;
        uploadedAt: string;
      }>
    : [];
  const attachmentUrlResults = await Promise.all(
    attachments.map(async (attachment) => {
      const { data: signed, error: signedError } = await supabase.storage
        .from("nexora-private-files")
        .createSignedUrl(attachment.filePath, 60, { download: attachment.fileName });
      return signedError
        ? { error: signedError.message, attachment: null }
        : { error: null, attachment: {
        id: attachment.fileId,
        fileName: attachment.fileName,
        kind: attachment.kind,
        uploadedAt: attachment.uploadedAt,
        url: signed.signedUrl,
      } };
    })
  );
  const attachmentUrlError = attachmentUrlResults.find((result) => result.error);
  if (attachmentUrlError?.error) {
    return NextResponse.json(
      { error: `Could not create a reference-file URL: ${attachmentUrlError.error}` },
      { status: 500 }
    );
  }
  const signedAttachments = attachmentUrlResults.flatMap((result) =>
    result.attachment ? [result.attachment] : []
  );
  return NextResponse.json({
    project: { ...project, customer_name: customer.full_name },
    requirements: requirementsResult.data
      ? {
          service_type: requirementsResult.data.service_type,
          service_details: requirementsResult.data.service_details,
          technical_requirements: requirementsResult.data.technical_requirements,
          approved_changes: requirementsResult.data.approved_changes,
        }
      : null,
    customerAttachments: signedAttachments,
    paymentStatus: queueResult.data?.status === "ASSIGNED" ? "VERIFIED" : "NOT_VERIFIED",
    tasks: tasksResult.data ?? [],
    milestones: milestonesResult.data ?? [],
    deliverables: deliverablesResult.data ?? [],
    messages: messagesResult.data ?? [],
  });
}
