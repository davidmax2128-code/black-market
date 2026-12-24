import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import { createSecurityAlert, recordAuditLog } from "@/lib/auth/audit";
import { registerActiveSession } from "@/lib/auth/session";
import { normalizePhoneNumber } from "@/lib/auth/worker-phone";
import {
  checkRateLimit,
  getAppUrl,
  getClientMetadata,
  isAllowedOrigin,
  normalizeEmail,
} from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getOptionalEnv } from "@/lib/env";

const registerSchema = z.object({
  email: z.string().email(),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters.")
    .max(128),
  fullName: z.string().min(2).max(100),
  phoneNumber: z.string().trim().min(3).max(32),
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
  const phoneNumber = normalizePhoneNumber(parsed.data.phoneNumber);
  if (!phoneNumber) {
    return NextResponse.json(
      { error: "Enter a valid phone number." },
      { status: 400 }
    );
  }

  const rateCheck = await checkRateLimit(`register:${ipAddress}`, 5, 10 * 60 * 1000);
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again later." },
      { status: 429 }
    );
  }

  const env = getOptionalEnv();
  if (
    !env.NEXT_PUBLIC_SUPABASE_URL ||
    (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) ||
    !env.SUPABASE_SERVICE_ROLE_KEY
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
      emailRedirectTo: `${baseUrl}/customer/auth/callback?portal=CUSTOMER`,
      data: {
        full_name: parsed.data.fullName.trim(),
      },
    },
  });

  if (error || !data.user) {
    return apiErrorResponse(
      error ?? new Error("Customer registration returned no user."),
      "api/auth/register",
      400
    );
  }

  const adminClient = createSupabaseAdminClient();
  const [{ data: existingRole, error: roleReadError }, { error: profileReadError }] =
    await Promise.all([
      adminClient
        .from("user_roles")
        .select("role")
        .eq("user_id", data.user.id)
        .maybeSingle(),
      adminClient
        .from("profiles")
        .select("id")
        .eq("id", data.user.id)
        .maybeSingle(),
    ]);

  if (roleReadError || profileReadError) {
    return NextResponse.json(
      { error: "Unable to verify the account. Please try again." },
      { status: 500 }
    );
  }

  if (existingRole && existingRole.role !== "CUSTOMER") {
    return NextResponse.json({
      ok: true,
      requiresEmailVerification: true,
      redirectTo: "/customer/login?reason=verify_email",
    });
  }

  const { error: profileInsertError } = await adminClient.from("profiles").upsert(
    {
      id: data.user.id,
      email,
      full_name: parsed.data.fullName.trim(),
      account_status: "ACTIVE",
    },
    { onConflict: "id" }
  );

  if (profileInsertError) {
    await adminClient.from("user_roles").delete().eq("user_id", data.user.id);
    return NextResponse.json(
      { error: "Unable to create the account profile. Please try again." },
      { status: 500 }
    );
  }

  const { error: roleInsertError } = await adminClient
    .from("user_roles")
    .upsert(
      { user_id: data.user.id, role: "CUSTOMER" },
      { onConflict: "user_id" }
    );
  let createdCustomerRole = !roleInsertError;

  if (roleInsertError) {
    const { data: currentRole, error: currentRoleError } = await adminClient
      .from("user_roles")
      .select("role")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (currentRoleError) {
      await adminClient.from("profiles").delete().eq("id", data.user.id);
      return NextResponse.json(
        { error: "Unable to verify the account role. Please try again." },
        { status: 500 }
      );
    }
    if (currentRole?.role !== "CUSTOMER") {
      await adminClient.from("profiles").delete().eq("id", data.user.id);
      return NextResponse.json({
        ok: true,
        requiresEmailVerification: true,
        redirectTo: "/customer/login?reason=verify_email",
      });
    }
    createdCustomerRole = false;
  }

  const { error: customerProfileError } = await adminClient
    .from("customer_profiles")
    .upsert(
      {
        user_id: data.user.id,
        company_name: parsed.data.companyName?.trim() || null,
        phone: phoneNumber,
      },
      { onConflict: "user_id" }
    );

  if (customerProfileError) {
    await adminClient.from("profiles").delete().eq("id", data.user.id);
    if (createdCustomerRole) {
      await adminClient.from("user_roles").delete().eq("user_id", data.user.id);
    }
    return NextResponse.json(
      { error: "Unable to create the customer profile. Please try again." },
      { status: 500 }
    );
  }

  const { error: contactInsertError } = await adminClient
    .from("customer_contact_details")
    .upsert(
      {
        customer_id: data.user.id,
        phone_number: phoneNumber,
        phone_verified_at: null,
      },
      { onConflict: "customer_id" }
    );
  if (contactInsertError) {
    await adminClient.from("customer_profiles").delete().eq("user_id", data.user.id);
    await adminClient.from("profiles").delete().eq("id", data.user.id);
    if (createdCustomerRole) {
      await adminClient.from("user_roles").delete().eq("user_id", data.user.id);
    }
    return NextResponse.json(
      { error: "Unable to save the customer contact details. Please try again." },
      { status: 500 }
    );
  }

  await recordAuditLog(adminClient, {
    actorId: data.user.id,
    action: "CUSTOMER_EMAIL_REGISTERED",
    targetAccountId: data.user.id,
    targetResource: "customer_profiles",
    newValue: { email, phone_status: "SAVED_UNVERIFIED" },
    ipAddress,
    userAgent,
  });

  if (data.session) {
    try {
      await registerActiveSession(adminClient, {
        userId: data.user.id,
        portal: "CUSTOMER",
        aalLevel: "aal1",
        ipAddress,
        userAgent,
      });
    } catch (sessionError) {
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        return apiErrorResponse(
          signOutError,
          "api/auth/register/session-signout",
          503,
          "SESSION_REGISTRATION_FAILED"
        );
      }
      return apiErrorResponse(
        sessionError,
        "api/auth/register/session",
        503,
        "SESSION_REGISTRATION_FAILED"
      );
    }
  }

  return NextResponse.json({
    ok: true,
    requiresEmailVerification: !data.session,
    requiresPhoneVerification: false,
    redirectTo: data.session
      ? "/customer/dashboard"
      : "/customer/login?reason=verify_email",
  });
}
