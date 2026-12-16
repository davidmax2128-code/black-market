import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const replySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(2).max(4000),
});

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
  const { data: tickets, error } = await supabase
    .from("support_tickets")
    .select("id, customer_id, subject, description, status, created_at, updated_at")
    .eq("assigned_worker_id", decision.context.userId)
    .order("updated_at", { ascending: false });
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/support-tickets", 500);
  }
  const ticketIds = (tickets ?? []).map((ticket) => ticket.id);
  const customerIds = [...new Set((tickets ?? []).map((ticket) => ticket.customer_id))];
  const [messagesResult, customersResult] = await Promise.all([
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
  ]);
  if (messagesResult.error || customersResult.error) {
    return apiErrorResponse(
      messagesResult.error ?? customersResult.error,
      "api/portals/worker/support-tickets",
      500
    );
  }

  const senderIds = [...new Set((messagesResult.data ?? []).map((item) => item.sender_id))];
  const { data: senders, error: sendersError } = senderIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", senderIds)
    : { data: [], error: null };
  if (sendersError) {
    return apiErrorResponse(sendersError, "api/portals/worker/support-tickets", 500);
  }

  const messagesByTicket = new Map<string, Array<Record<string, unknown>>>();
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

  return NextResponse.json({
    tickets: (tickets ?? []).map((ticket) => ({
      ...ticket,
      customer: customers.get(ticket.customer_id) ?? null,
      messages: messagesByTicket.get(ticket.id) ?? [],
    })),
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }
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
        { error: "This support ticket is not assigned to your account.", code: "SUPPORT_TICKET_UNAVAILABLE" },
        { status: 404 }
      );
    }
    return apiErrorResponse(error, "api/portals/worker/support-tickets/reply", 500);
  }
  return NextResponse.json({ message: Array.isArray(data) ? data[0] : data }, { status: 201 });
}
