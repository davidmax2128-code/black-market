import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { recordAuditLog } from "@/lib/auth/audit";
import { CUSTOMER_REMEMBER_COOKIE } from "@/lib/auth/constants";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import {
  NEXORA_SESSION_COOKIE,
  getAuthContext,
  revokeAllUserSessions,
  revokeSingleSession,
} from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const allDevices = Boolean((body as { allDevices?: boolean })?.allDevices);
  const { ipAddress, userAgent } = getClientMetadata(request.headers);

  const { context } = await getAuthContext();
  const supabase = await createSupabaseServerClient();

  if (context) {
    const adminClient = createSupabaseAdminClient();
    if (allDevices) {
      await revokeAllUserSessions(adminClient, {
        userId: context.userId,
        actorId: context.userId,
        reason: "USER_LOGOUT_ALL_DEVICES",
      });
    } else if (context.sessionId) {
      await revokeSingleSession(adminClient, {
        sessionId: context.sessionId,
        actorId: context.userId,
        reason: "USER_LOGOUT",
      });
    }

    await recordAuditLog(adminClient, {
      actorId: context.userId,
      action: allDevices ? "USER_LOGOUT_ALL_DEVICES" : "USER_LOGOUT",
      targetAccountId: context.userId,
      ipAddress,
      userAgent,
    });
  }

  await supabase.auth.signOut({ scope: allDevices ? "global" : "local" });

  try {
    const cookieStore = await cookies();
    cookieStore.delete(NEXORA_SESSION_COOKIE);
  } catch {
    // Ignore
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.delete(CUSTOMER_REMEMBER_COOKIE);
  return response;
}
