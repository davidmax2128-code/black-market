import { NextResponse } from "next/server";
import { z } from "zod";
import { PORTAL_CONFIG } from "@/lib/auth/constants";
import { recordLoginEvent } from "@/lib/auth/audit";
import { resolvePostAuthFlow } from "@/lib/auth/oauth";
import {
  checkRateLimit,
  getClientMetadata,
  isAllowedOrigin,
  normalizeEmail,
} from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicKey } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PortalType } from "@/lib/types/auth";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  portal: z.enum([
    "SUPER_ADMIN",
    "ADMIN",
    "FINANCE",
    "HR",
    "WORKER",
    "CUSTOMER",
  ]),
  inviteToken: z.string().optional(),
  next: z.string().optional(),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const body = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please provide a valid email and password." },
      { status: 400 }
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const portal = parsed.data.portal as PortalType;

  // Brute-force protection: max 8 attempts per 5 minutes per IP+email
  const rateCheck = checkRateLimit(
    `login:${ipAddress}:${email}`,
    8,
    5 * 60 * 1000
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      {
        error: `Too many sign-in attempts. Try again in ${rateCheck.retryAfterSeconds}s.`,
      },
      { status: 429 }
    );
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !getSupabasePublicKey() ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    return NextResponse.json(
      {
        error:
          "Authentication service is not configured yet. Set Supabase environment variables in .env.local.",
      },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.password,
  });

  const adminClient = createSupabaseAdminClient();

  if (error || !data.user) {
    await recordLoginEvent(adminClient, {
      email,
      portal,
      authMethod: "PASSWORD",
      success: false,
      failureReason: "INVALID_CREDENTIALS",
      ipAddress,
      userAgent,
    });

    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401 }
    );
  }

  const [{ data: aalData }, { data: factorsData }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const verifiedFactors = (factorsData?.totp ?? []).filter(
    (f) => f.status === "verified"
  );

  const outcome = await resolvePostAuthFlow(adminClient, {
    user: data.user,
    portal,
    authMethod: "PASSWORD",
    aal: aalData?.currentLevel === "aal2" ? "aal2" : "aal1",
    hasVerifiedTotpFactor: verifiedFactors.length > 0,
    inviteToken: parsed.data.inviteToken,
    requestedNext: parsed.data.next ?? PORTAL_CONFIG[portal].dashboardPath,
    ipAddress,
    userAgent,
  });

  if (!outcome.allowed) {
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: outcome.error, code: outcome.code },
      { status: 403 }
    );
  }

  return NextResponse.json({
    ok: true,
    redirectTo: outcome.redirectTo,
  });
}
