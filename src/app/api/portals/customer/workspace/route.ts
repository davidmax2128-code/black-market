import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("order"),
    productId: z.string().uuid(),
    serviceType: z.string().trim().min(2).max(80),
    serviceDetails: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
    discountCents: z.number().int().nonnegative().max(10_000_000).optional(),
  }),
  z.object({
    action: z.literal("deposit"),
    amountCents: z.number().int().positive().max(10_000_000),
    utr: z.string().trim().min(6).max(80),
    proofPath: z.string().trim().max(500).optional(),
  }),
  z.object({
    action: z.literal("refund"),
    amountCents: z.number().int().positive().max(10_000_000),
    bankAccountName: z.string().trim().min(2).max(120),
    bankAccountNumber: z.string().trim().min(4).max(80),
    bankIfsc: z.string().trim().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/),
  }),
  z.object({
    action: z.literal("profile"),
    fullName: z.string().trim().min(2).max(120),
    registrationNumber: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(7).max(30),
    telegramLink: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("settings"),
    languagePreference: z.enum(["en", "hi"]),
    emailNotifications: z.boolean(),
    telegramNotifications: z.boolean(),
  }),
  z.object({
    action: z.literal("ticket"),
    subject: z.string().trim().min(4).max(160),
    description: z.string().trim().min(10).max(2000),
  }),
  z.object({
    action: z.literal("feedback"),
    category: z.enum(["GENERAL", "PRODUCT", "SUPPORT", "PAYMENTS"]),
    rating: z.number().int().min(1).max(5).optional(),
    message: z.string().trim().min(10).max(2000),
  }),
  z.object({
    action: z.literal("message"),
    orderId: z.string().uuid(),
    message: z.string().trim().min(1).max(2000),
  }),
  z.object({
    action: z.literal("revision"),
    orderId: z.string().uuid(),
    message: z.string().trim().min(3).max(2000),
  }),
  z.object({
    action: z.literal("rating"),
    orderId: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(1000),
  }),
  z.object({
    action: z.literal("delete-account"),
    reason: z.string().trim().max(1000).optional(),
    bankAccountName: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().trim().min(2).max(120).optional()
    ),
    bankAccountNumber: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().trim().min(4).max(80).optional()
    ),
    bankIfsc: z.preprocess(
      (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
      z.string().trim().regex(/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/).optional()
    ),
  }),
  z.object({
    action: z.literal("notification-read"),
    notificationId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("notifications-read-all"),
  }),
  z.object({
    action: z.literal("notification-delete"),
    notificationId: z.string().uuid(),
  }),
  z.object({
    action: z.literal("sessions-sign-out-others"),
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

  const adminClient = createSupabaseAdminClient();
  const userId = decision.context.userId;

  await adminClient.from("wallet_accounts").upsert(
    { user_id: userId },
    { onConflict: "user_id" }
  );

  const [
    { data: profile },
    { data: wallet },
    { data: transactions },
    { data: orders },
    { data: invoices },
    { data: notifications },
    { data: tickets },
    { data: feedback },
    { data: products },
    { data: activeSessions },
    { data: deletionRequests },
  ] = await Promise.all([
    adminClient.from("customer_profiles").select("*").eq("user_id", userId).maybeSingle(),
    adminClient.from("wallet_accounts").select("*").eq("user_id", userId).maybeSingle(),
    adminClient.from("wallet_transactions").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    adminClient.from("orders").select("*").eq("customer_id", userId).order("created_at", { ascending: false }),
    adminClient.from("invoices").select("*").eq("customer_id", userId).order("issued_at", { ascending: false }),
    adminClient.from("customer_notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    adminClient.from("support_tickets").select("*").eq("customer_id", userId).order("created_at", { ascending: false }),
    adminClient.from("customer_feedback").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    adminClient.from("products").select("*").eq("is_published", true).order("name"),
    adminClient.from("active_sessions").select("id,device_info,ip_address,last_active_at,created_at,revoked_at").eq("user_id", userId).is("revoked_at", null).order("last_active_at", { ascending: false }),
    adminClient.from("account_deletion_requests").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
  ]);

  const orderIds = (orders ?? []).map((order) => order.id);
  const [
    { data: orderHistory },
    { data: orderMessages },
    { data: orderFiles },
    { data: orderRatings },
  ] = await Promise.all([
    orderIds.length
      ? adminClient.from("order_status_history").select("*").in("order_id", orderIds)
      : Promise.resolve({ data: [] }),
    orderIds.length
      ? adminClient.from("order_messages").select("*").in("order_id", orderIds).order("created_at")
      : Promise.resolve({ data: [] }),
    orderIds.length
      ? adminClient.from("order_files").select("*").in("order_id", orderIds).order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    orderIds.length
      ? adminClient.from("order_ratings").select("*").in("order_id", orderIds)
      : Promise.resolve({ data: [] }),
  ]);

  return NextResponse.json({
    profile: profile ?? null,
    wallet: wallet ?? { user_id: userId, balance_cents: 0 },
    transactions: transactions ?? [],
    orders: orders ?? [],
    invoices: invoices ?? [],
    notifications: notifications ?? [],
    tickets: tickets ?? [],
    feedback: feedback ?? [],
    products: products ?? [],
    activeSessions: activeSessions ?? [],
    deletionRequests: deletionRequests ?? [],
    orderHistory: orderHistory ?? [],
    orderMessages: orderMessages ?? [],
    orderFiles: orderFiles ?? [],
    orderRatings: orderRatings ?? [],
  });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await customerDecision();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid request." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const userId = decision.context.userId;
  const data = parsed.data;

  if (data.action === "notification-read") {
    const { error } = await adminClient
      .from("customer_notifications")
      .update({ is_read: true })
      .eq("id", data.notificationId)
      .eq("user_id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "notifications-read-all") {
    const { error } = await adminClient
      .from("customer_notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "notification-delete") {
    const { error } = await adminClient
      .from("customer_notifications")
      .delete()
      .eq("id", data.notificationId)
      .eq("user_id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "sessions-sign-out-others") {
    if (!decision.context.sessionId) {
      return NextResponse.json(
        { error: "The current session could not be identified." },
        { status: 400 }
      );
    }
    const { error } = await adminClient
      .from("active_sessions")
      .update({
        revoked_at: new Date().toISOString(),
        revoked_by: userId,
        revoke_reason: "USER_SIGN_OUT_OTHER_DEVICES",
      })
      .eq("user_id", userId)
      .neq("id", decision.context.sessionId)
      .is("revoked_at", null);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "order") {
    const supabase = await createSupabaseServerClient();
    const { data: orderId, error } = await supabase.rpc(
      "create_customer_order_from_wallet",
      {
        p_product_id: data.productId,
        p_service_type: data.serviceType,
        p_service_details: data.serviceDetails,
        p_discount_cents: data.discountCents ?? 0,
      }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, orderId });
  }

  if (data.action === "deposit") {
    const { error } = await adminClient.from("wallet_transactions").insert({
      user_id: userId,
      transaction_type: "DEPOSIT",
      status: "PENDING",
      amount_cents: data.amountCents,
      utr: data.utr,
      proof_path: data.proofPath ?? null,
      metadata: { submitted_by_customer: true },
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "refund") {
    const { data: wallet } = await adminClient
      .from("wallet_accounts")
      .select("balance_cents")
      .eq("user_id", userId)
      .maybeSingle();
    if (!wallet || wallet.balance_cents < data.amountCents) {
      return NextResponse.json({ error: "Refund amount exceeds wallet balance." }, { status: 400 });
    }
    const { error } = await adminClient.from("refund_requests").insert({
      user_id: userId,
      amount_cents: data.amountCents,
      bank_account_name: data.bankAccountName,
      bank_account_number: data.bankAccountNumber,
      bank_ifsc: data.bankIfsc.toUpperCase(),
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "profile") {
    const { error } = await adminClient.from("customer_profiles").upsert(
      {
        user_id: userId,
        company_name: data.fullName,
        registration_number: data.registrationNumber,
        phone: data.phone,
        telegram_link: data.telegramLink || null,
      },
      { onConflict: "user_id" }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await adminClient.from("profiles").update({ full_name: data.fullName }).eq("id", userId);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "settings") {
    const { error } = await adminClient.from("customer_profiles").update({
      language_preference: data.languagePreference,
      email_notifications: data.emailNotifications,
      telegram_notifications: data.telegramNotifications,
    }).eq("user_id", userId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "ticket") {
    const { error } = await adminClient.from("support_tickets").insert({
      customer_id: userId,
      subject: data.subject,
      description: data.description,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "feedback") {
    const { error } = await adminClient.from("customer_feedback").insert({
      user_id: userId,
      category: data.category,
      rating: data.rating ?? null,
      message: data.message,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "message" || data.action === "revision") {
    const { data: order } = await adminClient
      .from("orders")
      .select("id")
      .eq("id", data.orderId)
      .eq("customer_id", userId)
      .maybeSingle();
    if (!order) return NextResponse.json({ error: "Order not found." }, { status: 404 });
    const { error } = await adminClient.from("order_messages").insert({
      order_id: data.orderId,
      sender_id: userId,
      message: data.message,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (data.action === "revision") {
      await adminClient.from("order_status_history").insert({
        order_id: data.orderId,
        status: "REVISION_REQUESTED",
        note: data.message,
      });
    }
    return NextResponse.json({ ok: true });
  }

  if (data.action === "rating") {
    const { data: order } = await adminClient
      .from("orders")
      .select("id")
      .eq("id", data.orderId)
      .eq("customer_id", userId)
      .eq("status", "COMPLETED")
      .maybeSingle();
    if (!order) return NextResponse.json({ error: "Only completed orders can be rated." }, { status: 400 });
    const { error } = await adminClient.from("order_ratings").upsert(
      { order_id: data.orderId, customer_id: userId, rating: data.rating, comment: data.comment },
      { onConflict: "order_id" }
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  if (data.action === "delete-account") {
    const { data: wallet } = await adminClient
      .from("wallet_accounts")
      .select("balance_cents")
      .eq("user_id", userId)
      .maybeSingle();
    let refundRequestId: string | null = null;
    if (wallet && wallet.balance_cents > 0) {
      if (!data.bankAccountName || !data.bankAccountNumber || !data.bankIfsc) {
        return NextResponse.json(
          { error: "Bank details are required to refund your wallet balance before deletion." },
          { status: 400 }
        );
      }
      const { data: refundRequest, error: refundError } = await adminClient
        .from("refund_requests")
        .insert({
          user_id: userId,
          amount_cents: wallet.balance_cents,
          bank_account_name: data.bankAccountName,
          bank_account_number: data.bankAccountNumber,
          bank_ifsc: data.bankIfsc.toUpperCase(),
        })
        .select("id")
        .single();
      if (refundError || !refundRequest) {
        return NextResponse.json(
          { error: refundError?.message ?? "Unable to create the automatic refund request." },
          { status: 400 }
        );
      }
      refundRequestId = refundRequest.id;
    }
    const { error } = await adminClient.from("account_deletion_requests").insert({
      user_id: userId,
      reason: data.reason ?? null,
      status: refundRequestId ? "PENDING_REFUND" : "PENDING_ADMIN",
      refund_request_id: refundRequestId,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
