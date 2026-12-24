import { jsPDF } from "jspdf";
import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ invoiceId: string }> }
) {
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

  const { invoiceId } = await context.params;
  const adminClient = createSupabaseAdminClient();
  const [{ data: invoice }, { data: profile }] = await Promise.all([
    adminClient
      .from("invoices")
      .select("*")
      .eq("id", invoiceId)
      .eq("customer_id", decision.context.userId)
      .maybeSingle(),
    adminClient
      .from("customer_profiles")
      .select("registration_number")
      .eq("user_id", decision.context.userId)
      .maybeSingle(),
  ]);

  if (!invoice) {
    return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
  }

  const document = new jsPDF({ unit: "mm", format: "a4" });
  document.setFillColor(7, 11, 20);
  document.rect(0, 0, 210, 38, "F");
  document.setTextColor(248, 250, 252);
  document.setFont("helvetica", "bold");
  document.setFontSize(19);
  document.text("BLACK MARKET DIGITAL STUDIO", 18, 17);
  document.setFontSize(10);
  document.setFont("helvetica", "normal");
  document.text("Tax Invoice", 18, 27);

  document.setTextColor(15, 23, 42);
  document.setFontSize(11);
  document.text(`Invoice: ${invoice.invoice_number}`, 18, 51);
  document.text(`Date: ${new Date(invoice.issued_at).toLocaleDateString("en-IN")}`, 18, 58);
  document.text(`Customer: ${decision.context.profile.full_name}`, 18, 65);
  document.text(`Registration no.: ${profile?.registration_number ?? "Not provided"}`, 18, 72);

  document.setDrawColor(203, 213, 225);
  document.line(18, 80, 192, 80);
  document.setFont("helvetica", "bold");
  document.text("Billing details", 18, 89);
  document.setFont("helvetica", "normal");

  const details = [
    ["Course code", invoice.course_code ?? "N/A"],
    ["Course name", invoice.course_name ?? "N/A"],
    ["Course slot", invoice.course_slot ?? "N/A"],
    ["Service", invoice.service_name ?? "N/A"],
    ["Service price", formatMoney(invoice.amount_cents + invoice.discount_cents)],
    ["Discount", formatMoney(invoice.discount_cents)],
    ["Amount paid for this order", formatMoney(invoice.amount_cents)],
  ];

  let y = 98;
  for (const [label, value] of details) {
    document.setFont("helvetica", "bold");
    document.text(label, 18, y);
    document.setFont("helvetica", "normal");
    document.text(String(value), 82, y);
    y += 9;
  }

  document.setFillColor(240, 249, 255);
  document.roundedRect(18, y + 3, 174, 18, 3, 3, "F");
  document.setFont("helvetica", "bold");
  document.setTextColor(15, 23, 42);
  document.text(`Total paid: ${formatMoney(invoice.amount_cents)}`, 24, y + 14);
  document.setFont("helvetica", "normal");
  document.setFontSize(9);
  document.setTextColor(71, 85, 105);
  document.text("Payment source: Order payment record", 18, 276);
  document.text("Black Market Digital Studio • Secure customer invoice", 18, 283);

  const bytes = document.output("arraybuffer");
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${invoice.invoice_number}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
