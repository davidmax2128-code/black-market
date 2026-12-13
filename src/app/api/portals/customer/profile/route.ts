import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { getTwilioVerifyConfig, normalizePhoneNumber } from "@/lib/auth/worker-phone";
import { requestTwilioVerify } from "@/lib/auth/twilio-verify";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const profileActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("request_phone_verification"),
    phoneNumber: z.string().trim().min(3).max(32),
  }),
  z.object({
    action: z.literal("verify_phone"),
    code: z.string().trim().regex(/^\d{4,10}$/),
  }),
]);

async function customerDecision() {
  return requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:profile",
  });
}

export async function GET() {
  const decision = await customerDecision();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const customerId = decision.context.userId;
  const { error: customerProfileError } = await supabase
    .from("customer_profiles")
    .upsert({ user_id: customerId }, { onConflict: "user_id", ignoreDuplicates: true });
  if (customerProfileError) {
    return NextResponse.json({ error: "Could not initialize the customer profile." }, { status: 500 });
  }
  const { error: contactInitializeError } = await supabase
    .from("customer_contact_details")
    .upsert({ customer_id: customerId }, { onConflict: "customer_id", ignoreDuplicates: true });
  if (contactInitializeError) {
    return NextResponse.json({ error: "Could not initialize customer contact settings." }, { status: 500 });
  }

  const [profileResult, contactResult, pendingResult, requestResult, historyResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, full_name, created_at")
        .eq("id", customerId)
        .maybeSingle(),
      supabase
        .from("customer_contact_details")
        .select("phone_number, phone_verified_at")
        .eq("customer_id", customerId)
        .maybeSingle(),
      supabase
        .from("customer_phone_pending")
        .select("phone_number, submitted_at")
        .eq("customer_id", customerId)
        .maybeSingle(),
      supabase
        .from("customer_phone_verification_requests")
        .select("id, phone_number, status, expires_at, created_at")
        .eq("customer_id", customerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("customer_contact_change_history")
        .select("id, old_phone_number, new_phone_number, changed_at")
        .eq("customer_id", customerId)
        .order("changed_at", { ascending: false })
        .limit(10),
    ]);

  const error =
    profileResult.error ??
    contactResult.error ??
    pendingResult.error ??
    requestResult.error ??
    historyResult.error;
  if (error) {
    return NextResponse.json({ error: "Could not load customer contact details." }, { status: 500 });
  }
  if (!profileResult.data) {
    return NextResponse.json({ error: "Customer profile was not found." }, { status: 404 });
  }

  return NextResponse.json(
    {
      profile: profileResult.data,
      contact: contactResult.data,
      pendingPhone: pendingResult.data,
      phoneVerification: requestResult.data
        ? {
            ...requestResult.data,
            providerConfigured: Boolean(getTwilioVerifyConfig()),
          }
        : null,
      changeHistory: historyResult.data ?? [],
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
  }

  const decision = await customerDecision();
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
      { error: parsed.error.issues[0]?.message ?? "Invalid customer profile request." },
      { status: 400 }
    );
  }

  const supabase = createSupabaseAdminClient();
  const customerId = decision.context.userId;

  if (parsed.data.action === "request_phone_verification") {
    const phoneNumber = normalizePhoneNumber(parsed.data.phoneNumber);
    if (!phoneNumber) {
      return NextResponse.json(
        { error: "Enter a valid phone number in international format with its country calling code." },
        { status: 400 }
      );
    }

    const provider = getTwilioVerifyConfig();
    const { data, error } = await supabase.rpc("reserve_customer_phone_verification", {
      p_customer_id: customerId,
      p_phone_number: phoneNumber,
      p_provider_configured: Boolean(provider),
    });
    if (error) {
      const rateLimited = /wait before requesting|daily verification message limit/i.test(error.message);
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
        message: "Your phone number is saved, but remains unverified until SMS verification is configured.",
      });
    }

    const delivery = await requestTwilioVerify("Verifications", phoneNumber, provider);
    if (delivery.kind !== "ok") {
      const { error: updateError } = await supabase
        .from("customer_phone_verification_requests")
        .update({ status: "FAILED", updated_at: new Date().toISOString() })
        .eq("id", reservation.request_id)
        .eq("customer_id", customerId)
        .eq("status", "PENDING");
      if (updateError) {
        console.error("Could not record a failed customer phone verification delivery.");
        return NextResponse.json(
          { error: "The SMS could not be sent and its failure could not be recorded. Contact support." },
          { status: 500 }
        );
      }
      if (delivery.kind === "failed") {
        console.error("Twilio Verify could not send a customer verification message.", delivery.status);
      }
      return NextResponse.json(
        { error: "The verification message could not be sent. Please check the number or try again later." },
        { status: delivery.kind === "failed" ? 502 : 400 }
      );
    }

    const { error: referenceError } = await supabase
      .from("customer_phone_verification_requests")
      .update({
        provider_reference: delivery.reference,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reservation.request_id)
      .eq("customer_id", customerId)
      .eq("status", "PENDING");
    if (referenceError) {
      console.error("Could not save the customer phone verification provider reference.");
      return NextResponse.json(
        { error: "The verification message was sent, but its request could not be recorded. Contact support." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      status: "PENDING",
      providerConfigured: true,
      message: "Verification code sent. Enter it to confirm your phone number.",
    });
  }

  const provider = getTwilioVerifyConfig();
  if (!provider) {
    return NextResponse.json(
      { error: "Phone verification is unavailable until an SMS provider is configured." },
      { status: 503 }
    );
  }

  const { data: reservations, error: reserveError } = await supabase.rpc(
    "reserve_customer_phone_verification_attempt",
    { p_customer_id: customerId }
  );
  if (reserveError) {
    return NextResponse.json({ error: "Could not validate the phone verification request." }, { status: 400 });
  }
  const verification = reservations?.[0];
  if (!verification || verification.request_status !== "PENDING") {
    return NextResponse.json(
      { error: "The verification code expired or the attempt limit was reached. Request a new code." },
      { status: 400 }
    );
  }

  const check = await requestTwilioVerify(
    "VerificationCheck",
    verification.phone_number,
    provider,
    parsed.data.code
  );
  if (check.kind !== "ok") {
    if (check.kind === "failed") {
      console.error("Twilio Verify could not check a customer verification code.", check.status);
      return NextResponse.json({ error: "Phone verification is temporarily unavailable." }, { status: 502 });
    }
    return NextResponse.json({ error: "The verification code is incorrect or expired." }, { status: 400 });
  }

  const { data: verified, error: completeError } = await supabase.rpc(
    "complete_customer_phone_verification",
    { p_customer_id: customerId, p_request_id: verification.request_id }
  );
  if (completeError || !verified?.[0]) {
    console.error("Could not persist successful customer phone verification.", completeError?.message);
    return NextResponse.json(
      { error: "The phone was verified, but the profile update could not be saved. Contact support." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: "VERIFIED",
    contact: verified[0],
  });
}
