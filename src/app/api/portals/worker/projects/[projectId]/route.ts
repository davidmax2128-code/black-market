import { apiErrorResponse } from "@/lib/api/error-response";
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
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/worker/projects/[projectId]", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }
  const [customerResult, contactResult, pendingContactResult] = await Promise.all([
    supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", project.customer_id)
    .maybeSingle(),
    supabase
      .from("customer_contact_details")
      .select("phone_number, phone_verified_at")
      .eq("customer_id", project.customer_id)
      .maybeSingle(),
    supabase
      .from("customer_phone_pending")
      .select("phone_number")
      .eq("customer_id", project.customer_id)
      .maybeSingle(),
  ]);
  if (customerResult.error || contactResult.error || pendingContactResult.error) {
    return NextResponse.json(
      { error: "Could not load the assigned customer contact details." },
      { status: 500 }
    );
  }
  if (!customerResult.data) {
    return NextResponse.json({ error: "Customer profile was not found." }, { status: 500 });
  }
  const [tasksResult, milestonesResult, deliverablesResult, messagesResult, requirementsResult] =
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
    ]);
  const failed = [
    tasksResult,
    milestonesResult,
    deliverablesResult,
    messagesResult,
    requirementsResult,
  ].find((result) => result.error);
  if (failed?.error) {
    return apiErrorResponse(failed.error, "api/portals/worker/projects/[projectId]", 500);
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
      if (signedError) {
        console.error("[api/portals/worker/projects/[projectId]]", signedError);
        return { error: "Could not create a signed file URL.", attachment: null };
      }
      return { error: null, attachment: {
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
    return apiErrorResponse(
      attachmentUrlError.error,
      "api/portals/worker/projects/[projectId]"
    );
  }
  const signedAttachments = attachmentUrlResults.flatMap((result) =>
    result.attachment ? [result.attachment] : []
  );
  const { error: accessLogError } = await supabase
    .from("customer_contact_access_logs")
    .insert({
      customer_id: project.customer_id,
      actor_id: decision.context.userId,
      actor_role: "WORKER",
      access_context: "ASSIGNED_PROJECT",
      project_id: project.id,
    });
  if (accessLogError) {
    return NextResponse.json({ error: "Customer contact access could not be audited." }, { status: 500 });
  }

  return NextResponse.json(
    {
      project: {
        ...project,
        customer_name: customerResult.data.full_name,
        customer_email: customerResult.data.email,
        customer_phone:
          contactResult.data?.phone_number ??
          pendingContactResult.data?.phone_number ??
          null,
        customer_phone_status: contactResult.data?.phone_verified_at
          ? "VERIFIED"
          : contactResult.data?.phone_number || pendingContactResult.data?.phone_number
            ? "SAVED_UNVERIFIED"
            : "NOT_PROVIDED",
      },
      requirements: requirementsResult.data
        ? {
            service_type: requirementsResult.data.service_type,
            service_details: requirementsResult.data.service_details,
            technical_requirements: requirementsResult.data.technical_requirements,
            approved_changes: requirementsResult.data.approved_changes,
          }
        : null,
      customerAttachments: signedAttachments,
      tasks: tasksResult.data ?? [],
      milestones: milestonesResult.data ?? [],
      deliverables: deliverablesResult.data ?? [],
      messages: messagesResult.data ?? [],
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
