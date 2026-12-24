import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const reviewSchema = z.object({
  deliverableId: z.string().uuid(),
  decision: z.enum(["APPROVED", "REVISION_REQUIRED", "REJECTED"]),
  reason: z.string().trim().max(2000).default(""),
});

export async function GET() {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "deliverables:approve",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase
    .from("worker_deliverables")
    .select("id, project_id, worker_id, file_name, file_path, content_type, file_size_bytes, summary, review_status, version_number, submitted_at, sha256, customer_visible")
    .in("review_status", ["AWAITING_REVIEW", "SUBMITTED", "REVISION_REQUIRED", "APPROVED"])
    .is("deleted_at", null)
    .order("submitted_at", { ascending: true });
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/deliverables", 500);
  }
  const projectIds = [...new Set((data ?? []).map((item) => item.project_id))];
  const workerIds = [...new Set((data ?? []).map((item) => item.worker_id))];
  const [projectsResult, workersResult] = await Promise.all([
    projectIds.length
      ? supabase
          .from("worker_projects")
          .select("id, title, order_id, customer_id")
          .in("id", projectIds)
      : Promise.resolve({ data: [], error: null }),
    workerIds.length
      ? supabase.from("profiles").select("id, full_name, email").in("id", workerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (projectsResult.error || workersResult.error) {
    return apiErrorResponse(projectsResult.error?.message ?? workersResult.error?.message, "api/admin/projects/deliverables", 500);
  }

  const projects = new Map((projectsResult.data ?? []).map((row) => [row.id, row]));
  const workers = new Map((workersResult.data ?? []).map((row) => [row.id, row]));
  const { data: scanStatuses, error: scansError } = data?.length
    ? await supabase
        .from("project_file_scan_status")
        .select("deliverable_id, status, scanner_name, scan_message, scanned_at")
        .in("deliverable_id", data.map((item) => item.id))
    : { data: [], error: null };
  if (scansError) {
    return apiErrorResponse(scansError, "api/admin/projects/deliverables", 500);
  }
  const scans = new Map(
    (scanStatuses ?? []).map((row) => [row.deliverable_id, row])
  );
  return NextResponse.json({
    deliverables: (data ?? []).map((item) => ({
      ...item,
      project: projects.get(item.project_id) ?? null,
      worker: workers.get(item.worker_id) ?? null,
      scan: scans.get(item.id) ?? null,
    })),
  });
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "deliverables:approve",
  });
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
      { error: parsed.error.issues[0]?.message ?? "Invalid review decision." },
      { status: 400 }
    );
  }
  if (
    parsed.data.decision !== "APPROVED" &&
    parsed.data.reason.trim().length < 3
  ) {
    return NextResponse.json(
      { error: "A reason is required when requesting revisions or rejecting work." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.rpc("review_worker_deliverable", {
    p_deliverable_id: parsed.data.deliverableId,
    p_reviewer_id: decision.context.userId,
    p_decision: parsed.data.decision,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return apiErrorResponse(error, "api/admin/projects/deliverables", 409);
  }
  return NextResponse.json({ ok: true });
}
