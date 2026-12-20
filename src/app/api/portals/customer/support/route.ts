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
const ticketPageSize = 20;

export async function GET(request: Request) {
  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:tickets",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const rawOffset = new URL(request.url).searchParams.get("offset");
  const parsedOffset = z.coerce.number().int().min(0).max(100_000).safeParse(rawOffset ?? 0);
  if (!parsedOffset.success) {
    return NextResponse.json({ error: "Invalid ticket page offset." }, { status: 400 });
  }
  const offset = parsedOffset.data;
  const supabase = createSupabaseAdminClient();
  const { data: ticketRows, error } = await supabase
    .from("support_tickets")
    .select("id, subject, description, status, assigned_worker_id, created_at, updated_at")
    .eq("customer_id", decision.context.userId)
    .order("updated_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + ticketPageSize);
  if (error) {
    return apiErrorResponse(error, "api/portals/customer/support", 500);
  }

  const hasMore = (ticketRows ?? []).length > ticketPageSize;
  const tickets = (ticketRows ?? []).slice(0, ticketPageSize);
  const ticketIds = tickets.map((ticket) => ticket.id);
  const workerIds = [
    ...new Set(
      tickets
        .map((ticket) => ticket.assigned_worker_id)
        .filter((id): id is string => Boolean(id))
    ),
  ];
  const [messagesResult, workersResult] = await Promise.all([
    ticketIds.length
      ? supabase
          .from("support_ticket_messages")
          .select("id, ticket_id, sender_id, body, created_at")
          .in("ticket_id", ticketIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    workerIds.length
      ? supabase.from("profiles").select("id, full_name").in("id", workerIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (messagesResult.error || workersResult.error) {
    return apiErrorResponse(
      messagesResult.error ?? workersResult.error,
      "api/portals/customer/support",
      500
    );
  }

  const messagesByTicket = new Map<string, Array<Record<string, unknown>>>();
  for (const message of messagesResult.data ?? []) {
    messagesByTicket.set(message.ticket_id, [
      ...(messagesByTicket.get(message.ticket_id) ?? []),
      message,
    ]);
  }
  const workers = new Map(
    (workersResult.data ?? []).map((worker) => [worker.id, worker])
  );

  return NextResponse.json({
    tickets: tickets.map((ticket) => ({
      ...ticket,
      worker: ticket.assigned_worker_id
        ? workers.get(ticket.assigned_worker_id) ?? null
        : null,
      messages: messagesByTicket.get(ticket.id) ?? [],
    })),
    hasMore,
    nextOffset: hasMore ? offset + tickets.length : null,
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:tickets",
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
        { error: "This support ticket is unavailable for replies.", code: "SUPPORT_TICKET_UNAVAILABLE" },
        { status: 404 }
      );
    }
    return apiErrorResponse(error, "api/portals/customer/support/reply", 500);
  }
  return NextResponse.json({ message: Array.isArray(data) ? data[0] : data }, { status: 201 });
}
