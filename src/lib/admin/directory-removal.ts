import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { apiErrorResponse } from "@/lib/api/error-response";
import { revokeAllUserSessions } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type DirectoryRole = "CUSTOMER" | "WORKER";

export async function removeDirectoryAccount(
  request: Request,
  expectedRole: DirectoryRole
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "portal:security",
    requireRecentMfa: true,
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = z
    .object({
      targetUserId: z.string().uuid().optional(),
      targetUserIds: z.array(z.string().uuid()).min(1).max(1000).optional(),
    })
    .refine(
      (value) => Boolean(value.targetUserId) !== Boolean(value.targetUserIds),
      { message: "Provide one account or a list of accounts." }
    )
    .safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid account identifier." }, { status: 400 });
  }

  const targetUserIds = parsed.data.targetUserIds
    ? Array.from(new Set(parsed.data.targetUserIds))
    : [parsed.data.targetUserId as string];
  if (targetUserIds.includes(decision.context.userId)) {
    return NextResponse.json({ error: "You cannot remove your own account." }, { status: 400 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const supabase = createSupabaseAdminClient();
  for (const targetUserId of targetUserIds) {
    const { error } = await supabase.rpc("remove_directory_account_access", {
      p_actor_id: decision.context.userId,
      p_target_user_id: targetUserId,
      p_expected_role: expectedRole,
      p_ip_address: ipAddress,
      p_user_agent: userAgent,
    });
    if (error) {
      return apiErrorResponse(
        error,
        `api/admin/${expectedRole.toLowerCase()}-directory/removal`,
        400,
        "DIRECTORY_ACCOUNT_REMOVAL_FAILED"
      );
    }

    await revokeAllUserSessions(supabase, {
      userId: targetUserId,
      actorId: decision.context.userId,
      reason: "SUPER_ADMIN_DIRECTORY_ACCOUNT_REMOVAL",
    });
  }

  return NextResponse.json(
    { ok: true, removedCount: targetUserIds.length },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function removeFinanceDirectoryAccount(
  request: Request,
  expectedRole: DirectoryRole
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "directories:manage",
    requireRecentMfa: true,
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = z
    .object({
      targetUserId: z.string().uuid().optional(),
      targetUserIds: z.array(z.string().uuid()).min(1).max(1000).optional(),
    })
    .refine(
      (value) => Boolean(value.targetUserId) !== Boolean(value.targetUserIds),
      { message: "Provide one account or a list of accounts." }
    )
    .safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid account identifier." }, { status: 400 });
  }

  const targetUserIds = parsed.data.targetUserIds
    ? Array.from(new Set(parsed.data.targetUserIds))
    : [parsed.data.targetUserId as string];
  if (targetUserIds.includes(decision.context.userId)) {
    return NextResponse.json({ error: "You cannot remove your own account." }, { status: 400 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const supabase = createSupabaseAdminClient();
  for (const targetUserId of targetUserIds) {
    const { error } = await supabase.rpc("remove_finance_directory_account_access", {
      p_actor_id: decision.context.userId,
      p_target_user_id: targetUserId,
      p_expected_role: expectedRole,
      p_ip_address: ipAddress,
      p_user_agent: userAgent,
    });
    if (error) {
      return apiErrorResponse(
        error,
        `api/portals/finance/directory/${expectedRole.toLowerCase()}/removal`,
        400,
        "DIRECTORY_ACCOUNT_REMOVAL_FAILED"
      );
    }
    await revokeAllUserSessions(supabase, {
      userId: targetUserId,
      actorId: decision.context.userId,
      reason: "FINANCE_DIRECTORY_ACCOUNT_REMOVAL",
    });
  }

  return NextResponse.json(
    { ok: true, removedCount: targetUserIds.length },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}
