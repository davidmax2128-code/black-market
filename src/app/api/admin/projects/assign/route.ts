import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const assignmentSchema = z.object({
  orderId: z.string().uuid(),
  workerId: z.string().uuid(),
  priority: z.enum(["LOW", "NORMAL", "HIGH", "URGENT"]).default("NORMAL"),
  deadline: z.string().datetime().nullable().optional(),
  adminInstructions: z.string().trim().max(4000).default(""),
});

async function authorizeProjectAssignment() {
  return requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "projects:assign",
  });
}

export async function GET() {
  const decision = await authorizeProjectAssignment();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "WORKER")
    .limit(1000);
  if (roleError) {
    return apiErrorResponse(roleError, "api/admin/projects/assign", 500);
  }

  const workerIds = (roleRows ?? []).map((row) => row.user_id);
  if (!workerIds.length) {
    return NextResponse.json({ workers: [] }, {
      headers: { "Cache-Control": "private, no-store, max-age=0" },
    });
  }

  const [profilesResult, employeesResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, account_status")
      .in("id", workerIds)
      .eq("account_status", "ACTIVE"),
    supabase
      .from("employee_profiles")
      .select("user_id, employee_code, employment_status")
      .in("user_id", workerIds)
      .eq("employment_status", "ACTIVE"),
  ]);
  if (profilesResult.error || employeesResult.error) {
    return apiErrorResponse(
      profilesResult.error ?? employeesResult.error,
      "api/admin/projects/assign",
      500
    );
  }

  const employeeById = new Map(
    (employeesResult.data ?? []).map((employee) => [employee.user_id, employee])
  );
  const workers = (profilesResult.data ?? []).flatMap((profile) => {
    const employee = employeeById.get(profile.id);
    return employee
      ? [{
          id: profile.id,
          full_name: profile.full_name,
          employee_code: employee.employee_code,
        }]
      : [];
  });

  return NextResponse.json(
    { workers },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await authorizeProjectAssignment();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }
  if (decision.context.role !== "SUPER_ADMIN") {
    return NextResponse.json(
      { error: "Only a Super Admin can assign verified work." },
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
    "assign_paid_development_project",
    {
      p_order_id: parsed.data.orderId,
      p_worker_id: parsed.data.workerId,
      p_actor_id: decision.context.userId,
      p_priority: parsed.data.priority,
      p_deadline: parsed.data.deadline ?? null,
      p_admin_instructions: parsed.data.adminInstructions,
    }
  );
  if (error) {
    const message = error.message.toLowerCase();
    if (
      message.includes("already claimed") ||
      message.includes("already been claimed") ||
      message.includes("not awaiting") ||
      message.includes("no longer available")
    ) {
      return NextResponse.json(
        { error: "This work has already been assigned or is no longer available.", code: "PROJECT_UNAVAILABLE" },
        { status: 409 }
      );
    }
    if (message.includes("payment is not verified")) {
      return NextResponse.json(
        { error: "Payment must be verified before this work can be assigned.", code: "PAYMENT_NOT_VERIFIED" },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/admin/projects/assign", 409);
  }
  if (typeof projectId !== "string") {
    return apiErrorResponse(
      new Error("Project assignment returned an invalid result."),
      "api/admin/projects/assign",
      500
    );
  }

  return NextResponse.json({ projectId }, { status: 201 });
}
