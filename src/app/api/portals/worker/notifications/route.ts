import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const readSchema = z.object({ notificationId: z.string().uuid() });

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
  const { data, error } = await supabase
    .from("project_notifications")
    .select("id, project_id, event_key, title, body, read_at, created_at")
    .eq("recipient_id", decision.context.userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/notifications", 500);
  }
  return NextResponse.json({ notifications: data ?? [] });
}

export async function PATCH(request: Request) {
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
  const parsed = readSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification." }, { status: 400 });
  }
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase
    .from("project_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data.notificationId)
    .eq("recipient_id", decision.context.userId);
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/notifications", 500);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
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
  const parsed = readSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid notification." }, { status: 400 });
  }
  const supabase = createSupabaseAdminClient();
  const { error } = await supabase
    .from("project_notifications")
    .delete()
    .eq("id", parsed.data.notificationId)
    .eq("recipient_id", decision.context.userId);
  if (error) {
    return apiErrorResponse(error, "api/portals/worker/notifications", 500);
  }
  return NextResponse.json({ ok: true });
}
