import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const assignmentSchema = z.object({
  ticketId: z.string().uuid(),
  assignedWorkerId: z.string().uuid().nullable(),
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]),
});

const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(2).max(4000),
});

async function authorizeSupportAdmin(requireRecentMfa = false) {
  return requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "enquiries:manage",
    requireRecentMfa,
  });
}

export async function GET() {
  const decision = await authorizeSupportAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const [
    { data: tickets, error: ticketsError },
    { data: workerRoles, error: rolesError },
  ] = await Promise.all([
    supabase
      .from("support_tickets")
      .select("id, customer_id, assigned_worker_id, subject, description, status, created_at, updated_at")
      .order("updated_at", { ascending: false }),
    supabase.from("user_roles").select("user_id").eq("role", "WORKER"),
  ]);
  if (ticketsError || rolesError) {
    return apiErrorResponse(
      ticketsError ?? rolesError,
      "api/admin/support-tickets",
      500
    );
  }

  const ticketIds = (tickets ?? []).map((ticket) => ticket.id);
  const customerIds = [...new Set((tickets ?? []).map((ticket) => ticket.customer_id))];
  const workerIds = [
    ...new Set([
      ...(workerRoles ?? []).map((row) => row.user_id),
      ...(tickets ?? [])
        .map((ticket) => ticket.assigned_worker_id)
        .filter((id): id is string => Boolean(id)),
    ]),
  ];
  const [messagesResult, customersResult, workersResult] = await Promise.all([
    ticketIds.length
      ? supabase
          .from("support_ticket_messages")
          .select("id, ticket_id, sender_id, body, created_at")
          .in("ticket_id", ticketIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    customerIds.length
      ? supabase.from("profiles").select("id, full_name, email").in("id", customerIds)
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
    messagesResult.error,
    customersResult.error,
    workersResult.error,
  ].find(Boolean);
  if (lookupError) {
    return apiErrorResponse(lookupError, "api/admin/support-tickets", 500);
  }

  const activeWorkerIds = (workersResult.data ?? []).map((worker) => worker.id);
  const { data: employeeProfiles, error: employeeError } = activeWorkerIds.length
    ? await supabase
        .from("employee_profiles")
        .select("user_id, employee_code, department")
        .in("user_id", activeWorkerIds)
        .eq("employment_status", "ACTIVE")
    : { data: [], error: null };
  if (employeeError) {
    return apiErrorResponse(employeeError, "api/admin/support-tickets", 500);
  }

  const messagesByTicket = new Map<string, Array<Record<string, unknown>>>();
  const senderIds = [...new Set((messagesResult.data ?? []).map((row) => row.sender_id))];
  const { data: senders, error: sendersError } = senderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", senderIds)
    : { data: [], error: null };
  if (sendersError) {
    return apiErrorResponse(sendersError, "api/admin/support-tickets", 500);
  }
  for (const message of messagesResult.data ?? []) {
    messagesByTicket.set(message.ticket_id, [
      ...(messagesByTicket.get(message.ticket_id) ?? []),
      {
        ...message,
        sender: (senders ?? []).find((sender) => sender.id === message.sender_id) ?? null,
      },
    ]);
  }

  const customers = new Map(
    (customersResult.data ?? []).map((customer) => [customer.id, customer])
  );
  const employees = new Set((employeeProfiles ?? []).map((employee) => employee.user_id));
  const workers = (workersResult.data ?? [])
    .filter((worker) => employees.has(worker.id))
    .map((worker) => ({
      ...worker,
      employee:
        employeeProfiles?.find((employee) => employee.user_id === worker.id) ?? null,
    }));
  const workerMap = new Map(workers.map((worker) => [worker.id, worker]));

  return NextResponse.json({
    tickets: (tickets ?? []).map((ticket) => ({
      ...ticket,
      customer: customers.get(ticket.customer_id) ?? null,
      worker: ticket.assigned_worker_id
        ? workerMap.get(ticket.assigned_worker_id) ?? null
        : null,
      messages: messagesByTicket.get(ticket.id) ?? [],
    })),
    workers,
  });
}

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await authorizeSupportAdmin(true);
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  if (decision.context.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only a Super Admin can assign customer support tickets." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = assignmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid support ticket update." },
      { status: 400 }
    );
  }

  const { data, error } = await createSupabaseAdminClient().rpc(
    "update_support_ticket_assignment",
    {
      p_actor_id: decision.context.userId,
      p_ticket_id: parsed.data.ticketId,
      p_assigned_worker_id: parsed.data.assignedWorkerId,
      p_status: parsed.data.status,
    }
  );
  if (error) {
    if (error.code === "P0001") {
      return NextResponse.json(
        { error: "The ticket or selected worker is unavailable.", code: "SUPPORT_TICKET_UPDATE_REJECTED" },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/admin/support-tickets/assignment", 500);
  }
  return NextResponse.json({ ticket: Array.isArray(data) ? data[0] : data });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
  const decision = await authorizeSupportAdmin();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = replySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid support reply." },
      { status: 400 }
    );
  }
  const { data, error } = await createSupabaseAdminClient().rpc(
    "create_support_ticket_reply",
    {
      p_actor_id: decision.context.userId,
      p_ticket_id: parsed.data.ticketId,
      p_body: parsed.data.body,
    }
  );
  if (error) {
    if (error.code === "P0001") {
      return NextResponse.json(
        { error: "This support ticket is unavailable for replies.", code: "SUPPORT_TICKET_UNAVAILABLE" },
        { status: 404 }
      );
    }
    return apiErrorResponse(error, "api/admin/support-tickets/reply", 500);
  }
  return NextResponse.json({ message: Array.isArray(data) ? data[0] : data }, { status: 201 });
}
