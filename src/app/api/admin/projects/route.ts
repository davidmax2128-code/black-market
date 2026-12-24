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

const assignmentSchema = z.object({
  orderId: z.string().uuid(),
  workerId: z.string().uuid(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  deadline: z.string().datetime().nullable().optional(),
  adminInstructions: z.string().trim().max(4000).default(""),
  compensationModel: z.enum(["PROJECT", "MILESTONE", "HOURLY", "CUSTOM"]),
  compensationAmountCents: z.number().int().min(1).max(2_000_000_000),
  compensationTerms: z.string().trim().max(1000).default(""),
});

const reassignmentSchema = z.object({
  projectId: z.string().uuid(),
  workerId: z.string().uuid(),
  reason: z.string().trim().min(3).max(2000),
});

async function authorizeProjectAdmin() {
  return requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "projects:assign",
  });
}

export async function GET() {
  const decision = await authorizeProjectAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const [
    { data: queue, error: queueError },
    { data: workerRoles, error: rolesError },
    { data: projects, error: projectsError },
  ] = await Promise.all([
    supabase
      .from("project_fulfillment_queue")
      .select("id, order_id, customer_id, product_id, status, payment_verified_at, created_at")
      .eq("status", "AWAITING_REVIEW")
      .order("created_at", { ascending: true }),
    supabase.from("user_roles").select("user_id").eq("role", "WORKER"),
    supabase
      .from("worker_projects")
      .select("id, order_id, customer_id, assigned_worker_id, title, service_name, priority, progress_percent, status, customer_visible_progress, customer_visible_status, deadline, created_at, archived_at")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);
  if (queueError || rolesError || projectsError) {
    return apiErrorResponse(queueError?.message ?? rolesError?.message ?? projectsError?.message, "api/admin/projects", 500);
  }

  const workerIds = (workerRoles ?? []).map((row) => row.user_id);
  const orderIds = (queue ?? []).map((row) => row.order_id);
  const productIds = [...new Set((queue ?? []).map((row) => row.product_id))];
  const customerIds = [...new Set((queue ?? []).map((row) => row.customer_id))];
  const [ordersResult, productsResult, customersResult, workersResult] =
    await Promise.all([
      orderIds.length
        ? supabase
            .from("orders")
            .select("id, status, service_type, service_details, created_at")
            .in("id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      productIds.length
        ? supabase.from("products").select("id, slug, name").in("id", productIds)
        : Promise.resolve({ data: [], error: null }),
      customerIds.length
        ? supabase
            .from("profiles")
            .select("id, full_name, email")
            .in("id", customerIds)
        : Promise.resolve({ data: [], error: null }),
      workerIds.length
        ? supabase
            .from("profiles")
            .select("id, full_name, email, account_status")
            .in("id", workerIds)
            .eq("account_status", "ACTIVE")
        : Promise.resolve({ data: [], error: null }),
    ]);
  const lookupError = [
    ordersResult,
    productsResult,
    customersResult,
    workersResult,
  ].find((result) => result.error);
  if (lookupError?.error) {
    return apiErrorResponse(lookupError.error, "api/admin/projects", 500);
  }
  const { data: customerAttachments, error: attachmentsError } = orderIds.length
    ? await supabase
        .from("order_files")
        .select("id, order_id, file_name, kind, created_at")
        .in("order_id", orderIds)
        .order("created_at", { ascending: true })
    : { data: [], error: null };
  if (attachmentsError) {
    return apiErrorResponse(attachmentsError, "api/admin/projects", 500);
  }

  const employeeIds = (workersResult.data ?? []).map((worker) => worker.id);
  const projectIds = (projects ?? []).map((project) => project.id);
  const { data: employeeProfiles, error: employeeError } = employeeIds.length
    ? await supabase
        .from("employee_profiles")
        .select("user_id, employee_code, department, employment_status")
        .in("user_id", employeeIds)
        .eq("employment_status", "ACTIVE")
    : { data: [], error: null };
  if (employeeError) {
    return apiErrorResponse(employeeError, "api/admin/projects", 500);
  }
  const [projectMessagesResult, compensationRulesResult] = projectIds.length
    ? await Promise.all([
        supabase
          .from("project_messages")
          .select("id, project_id, sender_id, message_type, body, created_at")
          .in("project_id", projectIds)
          .order("created_at", { ascending: false })
          .limit(500),
        supabase
          .from("worker_compensation_rules")
          .select("project_id, worker_id, compensation_model, amount_cents, currency, terms, approved_by")
          .in("project_id", projectIds)
          .eq("active", true),
      ])
    : [
        { data: [], error: null },
        { data: [], error: null },
      ];
  const { data: projectMessages, error: projectMessagesError } =
    projectMessagesResult;
  const { data: compensationRules, error: compensationRulesError } =
    compensationRulesResult;
  if (projectMessagesError) {
    return apiErrorResponse(projectMessagesError, "api/admin/projects", 500);
  }
  if (compensationRulesError) {
    return apiErrorResponse(compensationRulesError, "api/admin/projects", 500);
  }
  const senderIds = [...new Set((projectMessages ?? []).map((row) => row.sender_id))];
  const { data: senders, error: sendersError } = senderIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", senderIds)
    : { data: [], error: null };
  if (sendersError) {
    return apiErrorResponse(sendersError, "api/admin/projects", 500);
  }

  const orders = new Map((ordersResult.data ?? []).map((row) => [row.id, row]));
  const products = new Map((productsResult.data ?? []).map((row) => [row.id, row]));
  const customers = new Map((customersResult.data ?? []).map((row) => [row.id, row]));
  const attachmentsByOrder = new Map<string, NonNullable<typeof customerAttachments>>();
  for (const attachment of customerAttachments ?? []) {
    attachmentsByOrder.set(attachment.order_id, [
      ...(attachmentsByOrder.get(attachment.order_id) ?? []),
      attachment,
    ]);
  }
  const activeEmployeeIds = new Set(
    (employeeProfiles ?? []).map((row) => row.user_id)
  );
  const workers = (workersResult.data ?? [])
    .filter((worker) => activeEmployeeIds.has(worker.id))
    .map((worker) => ({
      ...worker,
      employee: employeeProfiles?.find((profile) => profile.user_id === worker.id) ?? null,
    }));
  const senderMap = new Map((senders ?? []).map((sender) => [sender.id, sender]));
  const messagesByProject = new Map<string, Array<Record<string, unknown>>>();
  for (const message of projectMessages ?? []) {
    messagesByProject.set(message.project_id, [
      ...(messagesByProject.get(message.project_id) ?? []),
      { ...message, sender: senderMap.get(message.sender_id) ?? null },
    ]);
  }

  const queueWithPriority = (queue ?? []).map((item) => {
    const order = orders.get(item.order_id) ?? null;
    const deliveryPreference = getDeliveryPreference(order?.service_details);
    return {
      ...item,
      order,
      product: products.get(item.product_id) ?? null,
      customer: customers.get(item.customer_id) ?? null,
      customerAttachments: attachmentsByOrder.get(item.order_id) ?? [],
      deliveryPreference,
      priority: getOrderPriority(deliveryPreference),
    };
  });
  queueWithPriority.sort((left, right) => {
    if (left.priority !== right.priority) {
      return left.priority === "URGENT" ? -1 : 1;
    }
    return left.created_at.localeCompare(right.created_at);
  });

  return NextResponse.json({
    queue: queueWithPriority,
    workers,
    projects: (projects ?? []).map((project) => ({
      ...project,
      worker: workers.find((worker) => worker.id === project.assigned_worker_id) ?? null,
      messages: (messagesByProject.get(project.id) ?? []).reverse(),
      compensation:
        compensationRules?.find((rule) => rule.project_id === project.id) ?? null,
    })),
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await authorizeProjectAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  if (decision.context.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only Super Admin can assign workers or set worker compensation." },
      { status: 403 }
    );
  }
  const body = await request.json().catch(() => null);
  const parsed = assignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid assignment." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: projectId, error } = await supabase.rpc(
    "assign_paid_development_project_with_compensation",
    {
      p_order_id: parsed.data.orderId,
      p_worker_id: parsed.data.workerId,
      p_actor_id: decision.context.userId,
      p_priority: parsed.data.priority,
      p_deadline: parsed.data.deadline ?? null,
      p_admin_instructions: parsed.data.adminInstructions,
      p_compensation_model: parsed.data.compensationModel,
      p_compensation_amount_cents: parsed.data.compensationAmountCents,
      p_compensation_terms: parsed.data.compensationTerms
        ? { description: parsed.data.compensationTerms }
        : {},
    }
  );
  if (error) {
    return apiErrorResponse(error, "api/admin/projects", 409);
  }
  return NextResponse.json({ projectId }, { status: 201 });
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await authorizeProjectAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  const body = await request.json().catch(() => null);
  const parsed = reassignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid reassignment." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { error } = await supabase.rpc("reassign_worker_project", {
    p_project_id: parsed.data.projectId,
    p_worker_id: parsed.data.workerId,
    p_actor_id: decision.context.userId,
    p_reason: parsed.data.reason,
  });
  if (error) {
    return apiErrorResponse(error, "api/admin/projects", 409);
  }
  return NextResponse.json({ ok: true });
}
