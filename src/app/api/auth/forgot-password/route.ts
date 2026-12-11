import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  checkRateLimit,
  getAppUrl,
  getClientMetadata,
  isAllowedOrigin,
  normalizeEmail,
} from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const forgotSchema = z.object({
  email: z.string().email(),
  portal: z.enum(["ADMIN", "FINANCE", "HR", "WORKER", "CUSTOMER"]).optional(),
});

/**
 * Initiates verified-email password recovery via Supabase Auth.
 * Never permits recovery without verified email ownership or hardcoded bypasses.
 */
export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const body = await request.json().catch(() => null);
  const parsed = forgotSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const rateCheck = checkRateLimit(
    `forgot:${ipAddress}:${email}`,
    4,
    10 * 60 * 1000
  );

  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: "Too many recovery requests. Please wait before trying again." },
      { status: 429 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("id, account_status")
    .eq("email", email)
    .maybeSingle();

  // Do not send reset emails for suspended/deactivated accounts
  if (profile && profile.account_status === "ACTIVE") {
    const baseUrl = getAppUrl();

    const supabase = await createSupabaseServerClient();
    await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${baseUrl}/auth/reset-password`,
    });

    await adminClient.from("account_recovery_requests").insert({
      user_id: profile.id,
      recovery_type: "PASSWORD_RESET",
      status: "PENDING",
      requested_ip: ipAddress,
      notes: `Initiated from ${parsed.data.portal ?? "CUSTOMER"} portal`,
    });

    await recordAuditLog(adminClient, {
      actorId: profile.id,
      action: "PASSWORD_RECOVERY_REQUESTED",
      targetAccountId: profile.id,
      ipAddress,
      userAgent,
    });
  }

  // Always return a generic non-enumerating success message
  return NextResponse.json({
    ok: true,
    message:
      "If an active account matches that verified email address, password recovery instructions have been sent.",
  });
}
