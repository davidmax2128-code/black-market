import { NextResponse } from "next/server";
import { z } from "zod";
import { getTwilioVerifyConfig, normalizeWorkerPhoneNumber } from "@/lib/auth/worker-phone";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const profileActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("update_name"),
    fullName: z.string().trim().min(2).max(100),
  }),
  z.object({
    action: z.literal("request_phone_verification"),
    phoneNumber: z.string().trim().min(3).max(32),
  }),
  z.object({
    action: z.literal("verify_phone"),
    code: z.string().trim().regex(/^\d{4,10}$/),
  }),
]);

async function twilioVerifyRequest(
  endpoint: "Verifications" | "VerificationCheck",
  phoneNumber: string,
  config: NonNullable<ReturnType<typeof getTwilioVerifyConfig>>,
  code?: string
): Promise<
  | { kind: "ok"; reference: string }
  | { kind: "not_approved" }
  | { kind: "failed"; status?: number }
> {
  const authorization = Buffer.from(
    `${config.accountSid}:${config.authToken}`
  ).toString("base64");
  const fields = new URLSearchParams({ To: phoneNumber });
  if (endpoint === "Verifications") {
    fields.set("Channel", "sms");
  } else if (code) {
    fields.set("Code", code);
  }

  let response: Response;
  try {
    response = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(config.serviceSid)}/${endpoint}`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authorization}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: fields,
        signal: AbortSignal.timeout(10000),
      }
    );
  } catch {
    return { kind: "failed" };
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    return response.status === 400 || response.status === 404
      ? { kind: "not_approved" }
      : { kind: "failed", status: response.status };
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !("status" in payload) ||
    typeof payload.status !== "string"
  ) {
    return { kind: "failed", status: response.status };
  }

  if (endpoint === "Verifications") {
    if (!("sid" in payload) || typeof payload.sid !== "string") {
      return { kind: "failed", status: response.status };
    }
    return { kind: "ok", reference: payload.sid };
  }

  return payload.status === "approved"
    ? { kind: "ok", reference: "" }
    : { kind: "not_approved" };
}

export async function GET() {
  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "portal:worker",
    allowIncompleteWorkerContact: true,
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const workerId = decision.context.userId;
  const [profileResult, employeeResult, contactResult, requestResult, historyResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, full_name, avatar_url, account_status, created_at")
        .eq("id", workerId)
        .single(),
      supabase
        .from("employee_profiles")
        .select("employee_code, department, job_title, employment_status, hired_at")
        .eq("user_id", workerId)
        .maybeSingle(),
      supabase
        .from("employee_contact_details")
        .select("phone_number, phone_verified_at, phone_submitted_at")
        .eq("worker_id", workerId)
        .maybeSingle(),
      supabase
        .from("employee_phone_verification_requests")
        .select("id, phone_number, status, expires_at, created_at")
        .eq("worker_id", workerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("employee_profile_change_history")
        .select("id, field_name, old_value, new_value, created_at")
        .eq("worker_id", workerId)
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

  const error =
    profileResult.error ??
    employeeResult.error ??
    contactResult.error ??
    requestResult.error ??
    historyResult.error;
  if (error) {
    return NextResponse.json(
      { error: "Could not load worker profile details." },
      { status: 500 }
    );
  }
  if (!profileResult.data) {
    return NextResponse.json({ error: "Worker profile was not found." }, { status: 404 });
  }
  const { data: authUser, error: authError } = await supabase.auth.admin.getUserById(workerId);
  if (authError) {
    return NextResponse.json({ error: "Could not load worker email verification status." }, { status: 500 });
  }

  return NextResponse.json({
    profile: profileResult.data,
    employee: employeeResult.data,
    contact: contactResult.data,
    phoneVerification: requestResult.data
      ? {
          ...requestResult.data,
          providerConfigured: Boolean(getTwilioVerifyConfig()),
        }
      : null,
    changeHistory: historyResult.data ?? [],
    emailVerified: Boolean(
      authUser.user?.email_confirmed_at ||
        authUser.user?.app_metadata?.provider === "google"
    ),
  }, {
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "WORKER",
    requiredPermission: "portal:worker",
    allowIncompleteWorkerContact: true,
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = profileActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile update." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const workerId = decision.context.userId;

  if (parsed.data.action === "update_name") {
    const { data, error } = await supabase.rpc("update_worker_profile_name", {
      p_worker_id: workerId,
      p_full_name: parsed.data.fullName,
    });
    if (error) {
      return NextResponse.json({ error: "Could not update your profile name." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, fullName: data });
  }

  if (parsed.data.action === "request_phone_verification") {
    const phoneNumber = normalizeWorkerPhoneNumber(parsed.data.phoneNumber);
    if (!phoneNumber) {
      return NextResponse.json(
        { error: "Enter a valid phone number in international format, including its country code." },
        { status: 400 }
      );
    }

    const provider = getTwilioVerifyConfig();
    const { data, error } = await supabase.rpc("reserve_worker_phone_verification", {
      p_worker_id: workerId,
      p_phone_number: phoneNumber,
      p_provider_configured: Boolean(provider),
    });
    if (error) {
      const rateLimited = /wait before requesting|daily verification message limit/i.test(
        error.message
      );
      return NextResponse.json(
        {
          error: rateLimited
            ? "Please wait before requesting another verification message."
            : "Could not save your phone number for verification.",
        },
        { status: rateLimited ? 429 : 500 }
      );
    }

    const reservation = data?.[0];
    if (!reservation) {
      return NextResponse.json({ error: "Could not create a verification request." }, { status: 500 });
    }
    if (reservation.request_status === "VERIFIED") {
      return NextResponse.json({
        ok: true,
        status: "VERIFIED",
        phoneNumber,
        providerConfigured: Boolean(provider),
      });
    }
    if (!provider) {
      return NextResponse.json({
        ok: true,
        status: reservation.request_status,
        providerConfigured: false,
        message: "Your number is saved, but SMS verification is pending until a provider is configured.",
      });
    }

    const delivery = await twilioVerifyRequest(
      "Verifications",
      phoneNumber,
      provider
    );
    if (delivery.kind !== "ok") {
      if (delivery.kind === "failed") {
        console.error("Twilio Verify could not send a worker verification message.", delivery.status);
        const { error: updateError } = await supabase
          .from("employee_phone_verification_requests")
          .update({ status: "FAILED", updated_at: new Date().toISOString() })
          .eq("id", reservation.request_id)
          .eq("worker_id", workerId)
          .eq("status", "PENDING");
        if (updateError) {
          console.error("Could not record a failed worker phone verification delivery.");
          return NextResponse.json(
            { error: "The SMS could not be sent and its failure could not be recorded. Contact support." },
            { status: 500 }
          );
        }
      }
      return NextResponse.json(
        { error: "The verification message could not be sent. Please try again later." },
        { status: delivery.kind === "failed" ? 502 : 400 }
      );
    }

    const { error: referenceError } = await supabase
      .from("employee_phone_verification_requests")
      .update({
        provider_reference: delivery.reference,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reservation.request_id)
      .eq("worker_id", workerId)
      .eq("status", "PENDING");
    if (referenceError) {
      return NextResponse.json(
        { error: "The verification message was sent, but its request could not be recorded." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      status: "PENDING",
      providerConfigured: true,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
  }

  const provider = getTwilioVerifyConfig();
  if (!provider) {
    return NextResponse.json(
      { error: "SMS verification is unavailable until a provider is configured." },
      { status: 503 }
    );
  }

  const { data: verificationRows, error: verificationError } = await supabase.rpc(
    "reserve_worker_phone_verification_attempt",
    { p_worker_id: workerId }
  );
  if (verificationError) {
    const expiredOrMissing = /no active phone verification/i.test(verificationError.message);
    return NextResponse.json(
      { error: expiredOrMissing ? "The verification request expired. Request a new code." : "Could not prepare the verification attempt." },
      { status: expiredOrMissing ? 409 : 500 }
    );
  }
  const verification = verificationRows?.[0];
  if (!verification) {
    return NextResponse.json({ error: "Could not prepare the verification attempt." }, { status: 500 });
  }
  if (verification.request_status === "EXPIRED") {
    return NextResponse.json(
      { error: "The verification request expired. Request a new code." },
      { status: 409 }
    );
  }
  if (verification.request_status === "FAILED") {
    return NextResponse.json(
      { error: "Too many verification attempts. Request a new code." },
      { status: 429 }
    );
  }

  const check = await twilioVerifyRequest(
    "VerificationCheck",
    verification.phone_number,
    provider,
    parsed.data.code
  );
  if (check.kind === "failed") {
    console.error("Twilio Verify could not check a worker verification code.", check.status);
    return NextResponse.json(
      { error: "The verification provider could not be reached. Please try again." },
      { status: 502 }
    );
  }
  if (check.kind !== "ok") {
    return NextResponse.json(
      { error: "That code is incorrect or expired. Check it and try again." },
      { status: 400 }
    );
  }

  const { data: verified, error: completeError } = await supabase.rpc(
    "complete_worker_phone_verification",
    {
      p_worker_id: workerId,
      p_request_id: verification.id,
    }
  );
  if (completeError || !verified?.[0]) {
    console.error("Twilio approved a phone number but the worker profile update failed.");
    return NextResponse.json(
      { error: "The number was approved, but your profile could not be updated. Contact support." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: "VERIFIED",
    contact: verified[0],
  }, {
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}
