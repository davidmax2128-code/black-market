import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { normalizePhoneNumber } from "@/lib/auth/worker-phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const profileActionSchema = z.object({
  action: z.literal("save_phone"),
  phoneNumber: z.string().trim().min(3).max(32),
});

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

  const [profileResult, contactResult, pendingResult, historyResult] = await Promise.all([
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
  const phoneNumber = normalizePhoneNumber(parsed.data.phoneNumber);
  if (!phoneNumber) {
    return NextResponse.json(
      { error: "Enter a valid phone number in international format with its country calling code." },
      { status: 400 }
    );
  }

  const { data, error } = await supabase.rpc("save_customer_phone", {
    p_customer_id: customerId,
    p_phone_number: phoneNumber,
  });
  if (error) {
    console.error("Could not save the customer phone number.", error);
    return NextResponse.json(
      { error: "Could not save your phone number.", code: "CUSTOMER_PHONE_SAVE_FAILED" },
      { status: 500 }
    );
  }
  const contact = data?.[0];
  if (!contact) {
    console.error("The customer phone save operation returned no contact.");
    return NextResponse.json(
      { error: "Could not save your phone number.", code: "CUSTOMER_PHONE_SAVE_FAILED" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    status: contact.phone_verified_at ? "VERIFIED" : "SAVED",
    contact,
  });
}
