import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getDeliveryPreference,
  getOrderPriority,
} from "@/lib/orders/delivery-preference";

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
  const [projectsResult, queueResult] = await Promise.all([
    supabase
      .from("worker_projects")
      .select(
        "id, order_id, customer_id, title, customer_requirements, progress_percent, status, deadline, service_name, project_category, priority, admin_instructions, customer_visible_progress, customer_visible_status, created_at"
      )
      .eq("assigned_worker_id", decision.context.userId)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("project_fulfillment_queue")
      .select("order_id, product_id, payment_verified_at")
      .eq("status", "AWAITING_REVIEW")
      .order("created_at", { ascending: true }),
  ]);
  if (projectsResult.error) {
    return apiErrorResponse(projectsResult.error, "api/portals/worker/projects", 500);
  }
  if (queueResult.error) {
    return apiErrorResponse(queueResult.error, "api/portals/worker/projects", 500);
  }

  const projects = projectsResult.data ?? [];
  const availableQueue = queueResult.data ?? [];
  const queueOrderIds = availableQueue.map((item) => item.order_id);
  const queueProductIds = [...new Set(availableQueue.map((item) => item.product_id))];
  const projectIds = projects.map((project) => project.id);
  const [
    ordersResult,
    productsResult,
    tasksResult,
    milestonesResult,
    deliverablesResult,
  ] = await Promise.all([
    queueOrderIds.length
      ? supabase
          .from("orders")
          .select("id, amount_cents, service_details")
          .in("id", queueOrderIds)
      : Promise.resolve({ data: [], error: null }),
    queueProductIds.length
      ? supabase
          .from("products")
          .select("id, name")
          .in("id", queueProductIds)
      : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase
          .from("project_tasks")
          .select("id, project_id, title, description, required_deliverable, status, priority, deadline, submitted_at, updated_at")
          .eq("assigned_worker_id", decision.context.userId)
          .in("project_id", projectIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase
          .from("project_milestones")
          .select("id, project_id, title, position, status, customer_visible")
          .in("project_id", projectIds)
          .order("position", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    projectIds.length
      ? supabase
          .from("worker_deliverables")
          .select("id, project_id, file_name, summary, review_status, version_number, submitted_at, customer_visible")
          .in("project_id", projectIds)
          .order("submitted_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  const lookupError = [
    ordersResult,
    productsResult,
    tasksResult,
    milestonesResult,
    deliverablesResult,
  ].find((result) => result.error);
  if (lookupError?.error) {
    return apiErrorResponse(lookupError.error, "api/portals/worker/projects", 500);
  }

  const tasksByProject = new Map<string, typeof tasksResult.data>();
  const milestonesByProject = new Map<string, typeof milestonesResult.data>();
  const deliverablesByProject = new Map<string, typeof deliverablesResult.data>();
  for (const task of tasksResult.data ?? []) {
    tasksByProject.set(task.project_id, [
      ...(tasksByProject.get(task.project_id) ?? []),
      task,
    ]);
  }
  for (const milestone of milestonesResult.data ?? []) {
    milestonesByProject.set(milestone.project_id, [
      ...(milestonesByProject.get(milestone.project_id) ?? []),
      milestone,
    ]);
  }
  for (const deliverable of deliverablesResult.data ?? []) {
    deliverablesByProject.set(deliverable.project_id, [
      ...(deliverablesByProject.get(deliverable.project_id) ?? []),
      deliverable,
    ]);
  }
  const orderMap = new Map((ordersResult.data ?? []).map((order) => [order.id, order]));
  const productMap = new Map(
    (productsResult.data ?? []).map((product) => [product.id, product])
  );

  const availableProjects = availableQueue.flatMap((item) => {
    const order = orderMap.get(item.order_id);
    const product = productMap.get(item.product_id);
    if (!order || !product) return [];
    const details =
      order.service_details && typeof order.service_details === "object"
        ? (order.service_details as Record<string, unknown>)
        : {};
    const title =
      [details.websiteName, details.applicationName, details.topic]
        .find((value) => typeof value === "string" && value.trim()) as string | undefined;
    const requirements =
      [details.requirements, details.websitePurpose, details.applicationPurpose, details.topic]
        .find((value) => typeof value === "string" && value.trim()) as string | undefined;
    const deliveryPreference = getDeliveryPreference(details);
    return [{
      order_id: item.order_id,
      title: title?.trim() || product.name,
      service_name: product.name,
      amount_cents: order.amount_cents,
      customer_requirements: requirements?.trim() ?? "",
      payment_verified_at: item.payment_verified_at,
      deliveryPreference,
      priority: getOrderPriority(deliveryPreference),
    }];
  });
  availableProjects.sort((left, right) => {
    if (left.priority !== right.priority) {
      return left.priority === "URGENT" ? -1 : 1;
    }
    return left.payment_verified_at.localeCompare(right.payment_verified_at);
  });

  return NextResponse.json({
    projects: projects.map((project) => ({
      ...project,
      tasks: tasksByProject.get(project.id) ?? [],
      milestones: milestonesByProject.get(project.id) ?? [],
      deliverables: deliverablesByProject.get(project.id) ?? [],
    })),
    availableProjects,
  });
}

const customerUpdateSchema = z.object({
  projectId: z.string().uuid(),
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(2).max(4000),
});

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "worker:update_progress",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = customerUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid project update." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: project, error: projectError } = await supabase
    .from("worker_projects")
    .select("id, title")
    .eq("id", parsed.data.projectId)
    .eq("assigned_worker_id", decision.context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (projectError) {
    return apiErrorResponse(projectError, "api/portals/worker/projects", 500);
  }
  if (!project) {
    return NextResponse.json({ error: "Assigned project not found." }, { status: 404 });
  }

  const { data: update, error: updateError } = await supabase
    .from("customer_project_updates")
    .insert({
      project_id: project.id,
      submitted_by: decision.context.userId,
      title: parsed.data.title,
      body: parsed.data.body,
    })
    .select("id, project_id, title, body, status, created_at")
    .single();
  if (updateError) {
    return apiErrorResponse(updateError, "api/portals/worker/projects", 500);
  }

  const { data: administrators, error: adminsError } = await supabase
    .from("user_roles")
    .select("user_id")
    .in("role", ["SUPER_ADMIN"]);
  if (adminsError) {
    return apiErrorResponse(adminsError, "api/portals/worker/projects", 500);
  }

  if (administrators?.length) {
    const { error: notificationError } = await supabase
      .from("project_notifications")
      .insert(
        administrators.map(({ user_id }) => ({
          recipient_id: user_id,
          project_id: project.id,
          event_key: `CUSTOMER_UPDATE_REVIEW:${update.id}:${user_id}`,
          title: "Customer-visible update needs review",
          body: `${project.title}: ${update.title}`,
        }))
      );
    if (notificationError) {
      return apiErrorResponse(notificationError, "api/portals/worker/projects", 500);
    }
  }

  const { error: activityError } = await supabase
    .from("worker_activity_logs")
    .insert({
      project_id: project.id,
      actor_id: decision.context.userId,
      action: "CUSTOMER_UPDATE_SUBMITTED",
      details: { update_id: update.id },
    });
  if (activityError) {
    return apiErrorResponse(activityError, "api/portals/worker/projects", 500);
  }

  return NextResponse.json({ update }, { status: 201 });
}
