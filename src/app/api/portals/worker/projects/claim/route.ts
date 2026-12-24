import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const claimSchema = z.object({
  orderId: z.string().uuid(),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "worker:claim_projects",
  });
  if (!decision.allowed) {
    if (decision.code === "FORBIDDEN_PERMISSION") {
      return NextResponse.json(
        { error: "Only an active Worker account can claim this work.", code: "WORKER_REQUIRED" },
        { status: 403 }
      );
    }
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = claimSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid project claim." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: projectId, error } = await supabase.rpc(
    "claim_verified_development_project",
    {
      p_order_id: parsed.data.orderId,
      p_worker_id: decision.context.userId,
    }
  );
  if (error) {
    const message = error.message.toLowerCase();
    if (message.includes("only an active worker")) {
      return NextResponse.json(
        { error: "Only an active Worker account can claim this work.", code: "WORKER_REQUIRED" },
        { status: 403 }
      );
    }
    if (
      message.includes("already claimed") ||
      message.includes("already been claimed") ||
      message.includes("not awaiting") ||
      message.includes("no longer available")
    ) {
      return NextResponse.json(
        { error: "This work has already been claimed or is no longer available.", code: "PROJECT_UNAVAILABLE" },
        { status: 409 }
      );
    }
    if (message.includes("payment is not verified")) {
      return NextResponse.json(
        { error: "Payment must be verified before this work can be claimed.", code: "PAYMENT_NOT_VERIFIED" },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/portals/worker/projects/claim", 500);
  }
  if (typeof projectId !== "string") {
    return apiErrorResponse(
      new Error("Project claim returned an invalid result."),
      "api/portals/worker/projects/claim",
      500
    );
  }

  return NextResponse.json({ projectId }, { status: 201 });
}
