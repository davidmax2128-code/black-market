import { NextResponse } from "next/server";
import { z } from "zod";
import { createSecurityAlert, recordAuditLog } from "@/lib/auth/audit";
import {
  checkRateLimit,
  getAppUrl,
  getClientMetadata,
  isAllowedOrigin,
  normalizeEmail,
} from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicKey } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const registerSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128),
  fullName: z.string().min(2).max(100),
  companyName: z.string().max(120).optional(),
});

/**
 * Customer self-registration endpoint ONLY.
 * Explicitly blocks any attempt to inject or self-assign a staff role.
 */
export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const rawBody = await request.json().catch(() => null);

  if (rawBody && typeof rawBody === "object" && "role" in rawBody) {
    try {
      const adminClient = createSupabaseAdminClient();
      await createSecurityAlert(adminClient, {
        severity: "HIGH",
        category: "ROLE_INJECTION_ATTEMPT",
        message: `Blocked registration attempt specifying privileged role field from ${ipAddress}.`,
        metadata: { attempted_role: String((rawBody as Record<string, unknown>).role) },
      });
    } catch {
      // Ignore if admin client unavailable in partial test env
    }

    return NextResponse.json(
      {
        error:
          "Role selection is forbidden. Staff accounts require an official Super Admin invitation.",
      },
      { status: 403 }
    );
  }

  const parsed = registerSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Invalid registration details.",
      },
      { status: 400 }
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const rateCheck = checkRateLimit(`register:${ipAddress}`, 5, 10 * 60 * 1000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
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
          "Registration service is not configured yet. Set Supabase environment variables in .env.local.",
      },
      { status: 503 }
    );
  }

  const baseUrl = getAppUrl();

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${baseUrl}/auth/callback?portal=CUSTOMER`,
      data: {
        full_name: parsed.data.fullName.trim(),
      },
    },
  });

  if (error || !data.user) {
    return NextResponse.json(
      { error: error?.message ?? "Unable to register customer account." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  await adminClient.from("profiles").upsert(
    {
      id: data.user.id,
      email,
      full_name: parsed.data.fullName.trim(),
      account_status: "ACTIVE",
    },
    { onConflict: "id" }
  );

  await adminClient.from("user_roles").upsert(
    {
      user_id: data.user.id,
      role: "CUSTOMER",
    },
    { onConflict: "user_id" }
  );

  await adminClient.from("customer_profiles").upsert(
    {
      user_id: data.user.id,
      company_name: parsed.data.companyName?.trim() || null,
    },
    { onConflict: "user_id" }
  );

  await recordAuditLog(adminClient, {
    actorId: data.user.id,
    action: "CUSTOMER_EMAIL_REGISTERED",
    targetAccountId: data.user.id,
    targetResource: "customer_profiles",
    newValue: { email },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({
    ok: true,
    requiresEmailVerification: !data.session,
    redirectTo: data.session ? "/customer" : "/customer/login?reason=verify_email",
  });
}
