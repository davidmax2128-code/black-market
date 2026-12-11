import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "HR",
    requiredPermission: "hr:manage_employees",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: employees }, { data: payroll }, { data: leaveRecords }] =
    await Promise.all([
      supabase.from("employee_profiles").select("*").limit(100),
      supabase
        .from("hr_payroll_records")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("hr_leave_records")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100),
    ]);

  return NextResponse.json({
    employees: employees ?? [],
    payroll: payroll ?? [],
    leaveRecords: leaveRecords ?? [],
  });
}

const hrActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("calculate_payroll"),
    employeeId: z.string().uuid(),
    payPeriod: z.string().min(4).max(32),
    grossAmountCents: z.number().int().min(0),
    deductionsCents: z.number().int().min(0).default(0),
  }),
  z.object({
    action: z.literal("approve_payroll"),
    payrollId: z.string().uuid(),
  }),
]);

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = hrActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid HR payroll payload." }, { status: 400 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const adminClient = createSupabaseAdminClient();

  if (parsed.data.action === "approve_payroll") {
    // Only SUPER_ADMIN (with hr:approve_payroll + recent MFA) can approve payroll, AND never own salary
    const decision = await requireApiAuth({
      portal: "HR",
      requiredPermission: "hr:approve_payroll",
      requireRecentMfa: true,
    });
    if (!decision.allowed) {
      return NextResponse.json(
        { error: decision.message, code: decision.code },
        { status: decision.status }
      );
    }

    const { data: payrollRow } = await adminClient
      .from("hr_payroll_records")
      .select("employee_id")
      .eq("id", parsed.data.payrollId)
      .maybeSingle();

    if (!payrollRow) {
      return NextResponse.json({ error: "Payroll record not found." }, { status: 404 });
    }
    if (payrollRow.employee_id === decision.context.userId) {
      return NextResponse.json(
        { error: "Self-approval forbidden: an employee cannot approve their own salary payment." },
        { status: 403 }
      );
    }

    const { error } = await adminClient
      .from("hr_payroll_records")
      .update({
        status: "APPROVED",
        approved_by: decision.context.userId,
        approved_at: new Date().toISOString(),
      })
      .eq("id", parsed.data.payrollId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    await recordAuditLog(adminClient, {
      actorId: decision.context.userId,
      action: "HR_PAYROLL_APPROVED",
      targetAccountId: payrollRow.employee_id,
      targetResource: `hr_payroll_records:${parsed.data.payrollId}`,
      ipAddress,
      userAgent,
    });

    return NextResponse.json({ ok: true });
  }

  const decision = await requireApiAuth({
    portal: "HR",
    requiredPermission: "hr:calculate_payroll",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const netCents = Math.max(
    0,
    parsed.data.grossAmountCents - parsed.data.deductionsCents
  );

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("hr_payroll_records")
    .insert({
      employee_id: parsed.data.employeeId,
      pay_period: parsed.data.payPeriod,
      gross_amount_cents: parsed.data.grossAmountCents,
      deductions_cents: parsed.data.deductionsCents,
      net_amount_cents: netCents,
      status: "PENDING_APPROVAL",
      calculated_by: decision.context.userId,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  await recordAuditLog(adminClient, {
    actorId: decision.context.userId,
    action: "HR_PAYROLL_CALCULATED",
    targetAccountId: parsed.data.employeeId,
    targetResource: `hr_payroll_records:${data.id}`,
    ipAddress,
    userAgent,
  });

  return NextResponse.json({ payrollRecord: data }, { status: 201 });
}
