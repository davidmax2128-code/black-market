import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:orders",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: orders }, { data: invoices }, { data: tickets }] =
    await Promise.all([
      supabase
        .from("orders")
        .select("id, customer_id, product_id, amount_cents, status, service_type, service_details, discount_cents, idempotency_key, created_at, updated_at")
        .eq("customer_id", decision.context.userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("invoices")
        .select("id, order_id, customer_id, invoice_number, amount_cents, status, issued_at, course_code, course_name, course_slot, service_name, discount_cents, payment_source")
        .eq("customer_id", decision.context.userId)
        .order("issued_at", { ascending: false }),
      supabase
        .from("support_tickets")
        .select("id, customer_id, subject, description, status, created_at, updated_at")
        .eq("customer_id", decision.context.userId)
        .order("created_at", { ascending: false }),
    ]);

  return NextResponse.json({
    orders: orders ?? [],
    invoices: invoices ?? [],
    tickets: tickets ?? [],
  });
}

const ticketSchema = z.object({
  subject: z.string().min(4).max(160),
  description: z.string().min(10).max(2000),
});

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
  const parsed = ticketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid support ticket." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("support_tickets")
    .insert({
      customer_id: decision.context.userId,
      subject: parsed.data.subject,
      description: parsed.data.description,
    })
    .select("id, customer_id, subject, description, status, created_at, updated_at")
    .single();

  if (error) {
    return apiErrorResponse(error, "api/portals/customer/orders", 400);
  }

  return NextResponse.json({ ticket: data }, { status: 201 });
}
