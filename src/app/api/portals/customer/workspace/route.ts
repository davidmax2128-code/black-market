import { apiErrorResponse } from "@/lib/api/error-response";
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
    idempotencyKey: z.string().uuid(),
    serviceType: z.string().trim().min(2).max(80),
    serviceDetails: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
    discountCents: z.number().int().nonnegative().max(10_000_000).optional(),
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
    { data: projects, error: projectsError },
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
    adminClient
      .from("worker_projects")
      .select("id, order_id, status, service_name, title, customer_visible_status, customer_visible_progress, created_at")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false }),
    adminClient.from("customer_notifications").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    adminClient.from("support_tickets").select("*").eq("customer_id", userId).order("created_at", { ascending: false }),
    adminClient.from("customer_feedback").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
    adminClient.from("products").select("*").eq("is_published", true).order("name"),
    adminClient.from("active_sessions").select("id,device_info,ip_address,last_active_at,created_at,revoked_at").eq("user_id", userId).is("revoked_at", null).order("last_active_at", { ascending: false }),
    adminClient.from("account_deletion_requests").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
  ]);

  if (projectsError) {
    return apiErrorResponse(projectsError, "api/portals/customer/workspace", 500);
  }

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
    customerId: userId,
    profile: profile ?? null,
    wallet: wallet ?? { user_id: userId, balance_cents: 0 },
    transactions: transactions ?? [],
    orders: orders ?? [],
    invoices: invoices ?? [],
    projects: projects ?? [],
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
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "notifications-read-all") {
    const { error } = await adminClient
      .from("customer_notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("is_read", false);
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "notification-delete") {
    const { error } = await adminClient
      .from("customer_notifications")
      .delete()
      .eq("id", data.notificationId)
      .eq("user_id", userId);
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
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
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "order") {
    const { data: contact, error: contactError } = await adminClient
      .from("customer_contact_details")
      .select("phone_number")
      .eq("customer_id", userId)
      .maybeSingle();
    if (contactError) {
      return NextResponse.json({ error: "Could not verify the customer contact status." }, { status: 500 });
    }
    if (!contact?.phone_number) {
      return NextResponse.json(
        {
          error: "Save a mobile phone number before placing a paid order or development request.",
          code: "CUSTOMER_PHONE_REQUIRED",
          profilePath: "/customer/profile",
        },
        { status: 403 }
      );
    }

    const { data: product, error: productError } = await adminClient
      .from("products")
      .select("price_cents, is_published")
      .eq("id", data.productId)
      .eq("slug", data.serviceType)
      .maybeSingle();
    if (productError) {
      return apiErrorResponse(
        productError,
        "api/portals/customer/workspace/product-lookup",
        500,
        "ORDER_PRODUCT_LOOKUP_FAILED"
      );
    }
    if (!product?.is_published) {
      return NextResponse.json(
        {
          error: "This service is no longer available. Refresh the catalog and try again.",
          code: "SERVICE_UNAVAILABLE",
        },
        { status: 404 }
      );
    }
    if (product.price_cents < 0) {
      return NextResponse.json(
        {
          error: "This service has an invalid catalog price. Please contact support.",
          code: "SERVICE_PRICE_INVALID",
        },
        { status: 409 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const { data: orderId, error } = await supabase.rpc(
      "create_customer_order_from_wallet",
      {
        p_product_id: data.productId,
        p_service_type: data.serviceType,
        p_service_details: data.serviceDetails,
        p_discount_cents: 0,
        p_idempotency_key: data.idempotencyKey,
      }
    );
    if (error) {
      const databaseMessage = error.message.toLowerCase();
      if (databaseMessage.includes("insufficient wallet balance")) {
        return NextResponse.json(
          {
            error: "Your wallet balance is not enough for this order. Add funds and try again.",
            code: "INSUFFICIENT_WALLET_BALANCE",
          },
          { status: 409 }
        );
      }
      if (databaseMessage.includes("saved customer phone number")) {
        return NextResponse.json(
          {
            error: "Save a mobile number in your customer profile before placing this order.",
            code: "CUSTOMER_PHONE_REQUIRED",
            profilePath: "/customer/profile",
          },
          { status: 403 }
        );
      }
      if (databaseMessage.includes("service not found")) {
        return NextResponse.json(
          { error: "This service is no longer available. Refresh the catalog and try again.", code: "SERVICE_UNAVAILABLE" },
          { status: 404 }
        );
      }
      if (databaseMessage.includes("idempotency key was already used")) {
        return NextResponse.json(
          {
            error: "This order request key was already used for different order details. Submit the updated order again.",
            code: "ORDER_IDEMPOTENCY_KEY_REUSED",
          },
          { status: 409 }
        );
      }
      if (error.code === "PGRST202" || error.code === "42883") {
        return apiErrorResponse(
          error,
          "api/portals/customer/workspace/order-rpc",
          503,
          "ORDER_PROCESSING_UNAVAILABLE"
        );
      }
      return apiErrorResponse(
        error,
        "api/portals/customer/workspace/order",
        500,
        "ORDER_CREATION_FAILED"
      );
    }
    if (typeof orderId !== "string") {
      return apiErrorResponse(
        new Error("Order creation returned no order identifier."),
        "api/portals/customer/workspace/order",
        500,
        "ORDER_CREATION_FAILED"
      );
    }
    return NextResponse.json({ ok: true, orderId }, { status: 201 });
  }

  if (data.action === "refund") {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.rpc("request_wallet_refund", {
      p_amount_cents: data.amountCents,
      p_bank_account_name: data.bankAccountName,
      p_bank_account_number: data.bankAccountNumber,
      p_bank_ifsc: data.bankIfsc,
    });
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "profile") {
    const { error } = await adminClient.from("customer_profiles").upsert(
      {
        user_id: userId,
        company_name: data.fullName,
        telegram_link: data.telegramLink || null,
      },
      { onConflict: "user_id" }
    );
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    await adminClient.from("profiles").update({ full_name: data.fullName }).eq("id", userId);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "settings") {
    const { error } = await adminClient.from("customer_profiles").update({
      language_preference: data.languagePreference,
      email_notifications: data.emailNotifications,
      telegram_notifications: data.telegramNotifications,
    }).eq("user_id", userId);
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "ticket") {
    const { error } = await adminClient.from("support_tickets").insert({
      customer_id: userId,
      subject: data.subject,
      description: data.description,
    });
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  if (data.action === "feedback") {
    const { error } = await adminClient.from("customer_feedback").insert({
      user_id: userId,
      category: data.category,
      rating: data.rating ?? null,
      message: data.message,
    });
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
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
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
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
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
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
      const supabase = await createSupabaseServerClient();
      const { data: rpcRefundRequestId, error: refundError } = await supabase.rpc(
        "request_wallet_refund",
        {
          p_amount_cents: wallet.balance_cents,
          p_bank_account_name: data.bankAccountName,
          p_bank_account_number: data.bankAccountNumber,
          p_bank_ifsc: data.bankIfsc,
        }
      );
      if (refundError || !rpcRefundRequestId) {
        return apiErrorResponse(
          refundError ?? new Error("Refund request returned no identifier."),
          "api/portals/customer/workspace",
          400
        );
      }
      refundRequestId = rpcRefundRequestId as string;
    }
    const { error } = await adminClient.from("account_deletion_requests").insert({
      user_id: userId,
      reason: data.reason ?? null,
      status: refundRequestId ? "PENDING_REFUND" : "PENDING_ADMIN",
      refund_request_id: refundRequestId,
    });
    if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 400);
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
}
