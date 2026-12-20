import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  attachCustomerPaymentDisplay,
  getCustomerPaymentDisplayByOrder,
} from "@/lib/customer/payment-display";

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

export async function GET(request: Request) {
  const decision = await customerDecision();
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const userId = decision.context.userId;
  const searchParams = new URL(request.url).searchParams;
  const requestedOrderId = searchParams.get("orderId");

  if (requestedOrderId !== null) {
    const parsedOrderId = z.string().uuid().safeParse(requestedOrderId);
    if (!parsedOrderId.success) {
      return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
    }

    const { data: ownedOrder, error: ownershipError } = await adminClient
      .from("orders")
      .select("id")
      .eq("id", parsedOrderId.data)
      .eq("customer_id", userId)
      .maybeSingle();
    if (ownershipError) {
      return apiErrorResponse(
        ownershipError,
        "api/portals/customer/workspace/order-detail",
        500
      );
    }
    if (!ownedOrder) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const [
      { data: orderHistory, error: orderHistoryError },
      { data: orderMessages, error: orderMessagesError },
      { data: orderFiles, error: orderFilesError },
      { data: orderRatings, error: orderRatingsError },
    ] = await Promise.all([
      adminClient
        .from("order_status_history")
        .select("id, order_id, status, note, created_at")
        .eq("order_id", parsedOrderId.data)
        .order("created_at", { ascending: true }),
      adminClient
        .from("order_messages")
        .select("id, order_id, sender_id, message, created_at")
        .eq("order_id", parsedOrderId.data)
        .order("created_at", { ascending: true }),
      adminClient
        .from("order_files")
        .select("id, order_id, file_name, created_at")
        .eq("order_id", parsedOrderId.data)
        .order("created_at", { ascending: false }),
      adminClient
        .from("order_ratings")
        .select("order_id, rating, comment, created_at")
        .eq("order_id", parsedOrderId.data)
        .maybeSingle(),
    ]);

    const detailError = [
      orderHistoryError,
      orderMessagesError,
      orderFilesError,
      orderRatingsError,
    ].find((error) => error !== null);
    if (detailError) {
      return apiErrorResponse(
        detailError,
        "api/portals/customer/workspace/order-detail",
        500
      );
    }

    return NextResponse.json({
      orderHistory: orderHistory ?? [],
      orderMessages: (orderMessages ?? []).map(
        ({ sender_id, ...message }) => ({
          ...message,
          sender_role: sender_id === userId ? "CUSTOMER" : "TEAM",
        })
      ),
      orderFiles: orderFiles ?? [],
      orderRatings: orderRatings ? [orderRatings] : [],
    });
  }

  const requestedSection = searchParams.get("section");
  if (requestedSection !== null) {
    const section = z
      .enum(["dashboard", "wallet", "orders", "invoices", "new-order", "profile", "settings"])
      .safeParse(requestedSection);
    if (!section.success) {
      return NextResponse.json({ error: "Invalid workspace section." }, { status: 400 });
    }
    const pagedSections = new Set(["wallet", "orders", "invoices"]);
    const parsedPage = z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .safeParse(searchParams.get("page") ?? "1");
    if (pagedSections.has(section.data) && !parsedPage.success) {
      return NextResponse.json({ error: "Invalid page number." }, { status: 400 });
    }
    const page = parsedPage.success ? parsedPage.data : 1;
    const pageSize = 25;
    const rangeStart = (page - 1) * pageSize;

    if (section.data === "wallet") {
      const [
        { data: wallet, error: walletError },
        { data: transactionRows, count: transactionCount, error: transactionsError },
      ] = await Promise.all([
        adminClient
          .from("wallet_accounts")
          .select("user_id, balance_cents")
          .eq("user_id", userId)
          .maybeSingle(),
        adminClient
          .from("wallet_transactions")
          .select("id, transaction_type, status, amount_cents, reference, order_id, metadata, created_at", { count: "exact" })
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .range(rangeStart, rangeStart + pageSize),
      ]);
      const queryError = walletError ?? transactionsError;
      if (queryError) {
        return apiErrorResponse(queryError, "api/portals/customer/workspace", 500);
      }
      return NextResponse.json({
        wallet: wallet ?? { user_id: userId, balance_cents: 0 },
        transactions: transactionRows?.slice(0, pageSize) ?? [],
        pagination: {
          transactions: {
            page,
            hasMore: (transactionRows?.length ?? 0) > pageSize,
            total: transactionCount ?? 0,
          },
        },
      });
    }

    if (section.data === "orders") {
      const parsedStatus = z
        .enum([
          "ALL",
          "PENDING",
          "PROCESSING",
          "PAID",
          "COMPLETED",
          "FAILED",
          "CANCELLED",
          "REFUNDED",
        ])
        .safeParse(searchParams.get("status") ?? "ALL");
      const parsedSort = z
        .enum(["newest", "oldest"])
        .safeParse(searchParams.get("sort") ?? "newest");
      const orderSearch = (searchParams.get("q") ?? "").trim();
      if (!parsedStatus.success || !parsedSort.success || orderSearch.length > 100) {
        return NextResponse.json({ error: "Invalid order filters." }, { status: 400 });
      }

      let failedOrderIds: string[] | null = null;
      if (parsedStatus.data === "FAILED") {
        const { data: failedPayments, error: paymentError } = await adminClient
          .from("customer_payments")
          .select("order_id")
          .eq("customer_id", userId)
          .eq("status", "FAILED");
        if (paymentError) {
          return apiErrorResponse(
            paymentError,
            "api/portals/customer/workspace",
            500
          );
        }
        failedOrderIds = [
          ...new Set((failedPayments ?? []).map((payment) => payment.order_id)),
        ];
        if (!failedOrderIds.length) {
          return NextResponse.json({
            orders: [],
            pagination: {
              orders: { page, hasMore: false, total: 0 },
            },
          });
        }
      }

      let orderQuery = adminClient
        .from("orders")
        .select("id, amount_cents, status, service_type, created_at, updated_at", { count: "exact" })
        .eq("customer_id", userId);
      if (orderSearch) {
        const orderIdSearch = z.string().uuid().safeParse(orderSearch);
        orderQuery = orderIdSearch.success
          ? orderQuery.eq("id", orderIdSearch.data)
          : orderQuery.ilike("service_type", `%${orderSearch}%`);
      }
      if (parsedStatus.data === "FAILED" && failedOrderIds) {
        orderQuery = orderQuery.in("id", failedOrderIds);
      } else if (parsedStatus.data === "PROCESSING") {
        orderQuery = orderQuery.in("status", ["IN_PROGRESS", "PROCESSING"]);
      } else if (parsedStatus.data !== "ALL") {
        orderQuery = orderQuery.eq("status", parsedStatus.data);
      }
      const {
        data: orderRows,
        count,
        error,
      } = await orderQuery
        .order("created_at", { ascending: parsedSort.data === "oldest" })
        .range(rangeStart, rangeStart + pageSize);
      if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 500);
      const pageOrders = orderRows?.slice(0, pageSize) ?? [];
      const paymentDisplay = await getCustomerPaymentDisplayByOrder(
        adminClient,
        userId,
        pageOrders.map((order) => String(order.id))
      );
      if (paymentDisplay.error) {
        return apiErrorResponse(
          paymentDisplay.error,
          "api/portals/customer/workspace",
          500
        );
      }
      return NextResponse.json({
        orders: attachCustomerPaymentDisplay(
          pageOrders,
          paymentDisplay.details
        ),
        pagination: {
          orders: {
            page,
            hasMore: (orderRows?.length ?? 0) > pageSize,
            total: count ?? 0,
          },
        },
      });
    }

    if (section.data === "invoices") {
      const rawInvoiceSearch = (searchParams.get("q") ?? "").trim();
      if (rawInvoiceSearch.length > 100) {
        return NextResponse.json({ error: "Invoice search is too long." }, { status: 400 });
      }
      const invoiceSearch = rawInvoiceSearch
        .replace(/[^\p{L}\p{N}\s._-]/gu, "")
        .trim();
      if (rawInvoiceSearch && !invoiceSearch) {
        return NextResponse.json({
          invoices: [],
          pagination: {
            invoices: { page, hasMore: false, total: 0 },
          },
        });
      }
      let invoiceQuery = adminClient
        .from("invoices")
        .select("id, order_id, invoice_number, amount_cents, status, issued_at, course_code, course_name, course_slot, service_name", { count: "exact" })
        .eq("customer_id", userId);
      if (invoiceSearch) {
        invoiceQuery = invoiceQuery.or(
          `invoice_number.ilike.%${invoiceSearch}%,service_name.ilike.%${invoiceSearch}%`
        );
      }
      const { data: invoiceRows, count, error } = await invoiceQuery
        .order("issued_at", { ascending: false })
        .range(rangeStart, rangeStart + pageSize);
      if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 500);
      const pageInvoices = invoiceRows?.slice(0, pageSize) ?? [];
      const paymentDisplay = await getCustomerPaymentDisplayByOrder(
        adminClient,
        userId,
        pageInvoices.map((invoice) => String(invoice.order_id))
      );
      if (paymentDisplay.error) {
        return apiErrorResponse(
          paymentDisplay.error,
          "api/portals/customer/workspace",
          500
        );
      }
      return NextResponse.json({
        invoices: attachCustomerPaymentDisplay(
          pageInvoices,
          paymentDisplay.details,
          "order_id"
        ),
        pagination: {
          invoices: {
            page,
            hasMore: (invoiceRows?.length ?? 0) > pageSize,
            total: count ?? 0,
          },
        },
      });
    }

    if (section.data === "profile") {
      const { data: profile, error } = await adminClient
        .from("customer_profiles")
        .select("company_name, telegram_link, language_preference, email_notifications, telegram_notifications")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) return apiErrorResponse(error, "api/portals/customer/workspace", 500);
      return NextResponse.json({ profile: profile ?? null });
    }

    if (section.data === "settings") {
      const [
        { data: profile, error: profileError },
        { data: activeSessions, error: sessionsError },
      ] = await Promise.all([
        adminClient
          .from("customer_profiles")
          .select("company_name, telegram_link, language_preference, email_notifications, telegram_notifications")
          .eq("user_id", userId)
          .maybeSingle(),
        adminClient
          .from("active_sessions")
          .select("id, device_info, ip_address, last_active_at")
          .eq("user_id", userId)
          .is("revoked_at", null)
          .order("last_active_at", { ascending: false }),
      ]);
      const queryError = profileError ?? sessionsError;
      if (queryError) {
        return apiErrorResponse(queryError, "api/portals/customer/workspace", 500);
      }
      return NextResponse.json({
        profile: profile ?? null,
        activeSessions: activeSessions ?? [],
      });
    }

    if (section.data === "new-order") {
      const [
        { data: wallet, error: walletError },
        { data: products, error: productsError },
      ] = await Promise.all([
        adminClient
          .from("wallet_accounts")
          .select("user_id, balance_cents")
          .eq("user_id", userId)
          .maybeSingle(),
        adminClient
          .from("products")
          .select("id, slug, name, description, price_cents")
          .eq("is_published", true)
          .order("name")
          .limit(100),
      ]);
      const queryError = walletError ?? productsError;
      if (queryError) {
        return apiErrorResponse(queryError, "api/portals/customer/workspace", 500);
      }
      return NextResponse.json({
        wallet: wallet ?? { user_id: userId, balance_cents: 0 },
        products: products ?? [],
      });
    }

    const [
      { data: wallet, error: walletError },
      { data: orders, count: totalOrders, error: ordersError },
      { count: activeOrders, error: activeOrdersError },
      { data: invoices, error: invoicesError },
      { data: projects, error: projectsError },
      { data: notifications, error: notificationsError },
      { count: unreadNotifications, error: unreadNotificationsError },
      { data: products, count: productCount, error: productsError },
    ] = await Promise.all([
      adminClient
        .from("wallet_accounts")
        .select("user_id, balance_cents")
        .eq("user_id", userId)
        .maybeSingle(),
      adminClient
        .from("orders")
        .select("id, amount_cents, status, service_type, created_at, updated_at", { count: "exact" })
        .eq("customer_id", userId)
        .order("created_at", { ascending: false })
        .limit(5),
      adminClient
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("customer_id", userId)
        .in("status", ["PENDING", "PAID", "IN_PROGRESS"]),
      adminClient
        .from("invoices")
        .select("id, order_id, invoice_number, amount_cents, status, issued_at, course_code, course_name, course_slot, service_name")
        .eq("customer_id", userId)
        .order("issued_at", { ascending: false })
        .limit(3),
      adminClient
        .from("worker_projects")
        .select("status")
        .eq("customer_id", userId),
      adminClient
        .from("customer_notifications")
        .select("id, title, message, kind, is_read, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(6),
      adminClient
        .from("customer_notifications")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("is_read", false),
      adminClient
        .from("products")
        .select("id, slug, name, description, price_cents", { count: "exact" })
        .eq("is_published", true)
        .order("name")
        .limit(3),
    ]);
    const queryError = [
      walletError,
      ordersError,
      activeOrdersError,
      invoicesError,
      projectsError,
      notificationsError,
      unreadNotificationsError,
      productsError,
    ].find((error) => error !== null);
    if (queryError) {
      return apiErrorResponse(queryError, "api/portals/customer/workspace", 500);
    }
    const paymentDisplay = await getCustomerPaymentDisplayByOrder(
      adminClient,
      userId,
      [
        ...(orders ?? []).map((order) => String(order.id)),
        ...(invoices ?? []).map((invoice) => String(invoice.order_id)),
      ]
    );
    if (paymentDisplay.error) {
      return apiErrorResponse(
        paymentDisplay.error,
        "api/portals/customer/workspace",
        500
      );
    }
    return NextResponse.json({
      customerId: userId,
      wallet: wallet ?? { user_id: userId, balance_cents: 0 },
      orders: attachCustomerPaymentDisplay(orders ?? [], paymentDisplay.details),
      invoices: attachCustomerPaymentDisplay(
        invoices ?? [],
        paymentDisplay.details,
        "order_id"
      ),
      projects: projects ?? [],
      notifications: notifications ?? [],
      products: products ?? [],
      dashboardSummary: {
        totalOrders: totalOrders ?? 0,
        activeOrders: activeOrders ?? 0,
        unreadNotifications: unreadNotifications ?? 0,
        productCount: productCount ?? 0,
      },
    });
  }

  const [
    { data: profile, error: profileError },
    { data: wallet, error: walletError },
    { data: transactions, error: transactionsError },
    { data: orders, error: ordersError },
    { data: invoices, error: invoicesError },
    { data: projects, error: projectsError },
    { data: notifications, error: notificationsError },
    { data: products, error: productsError },
    { data: activeSessions, error: activeSessionsError },
  ] = await Promise.all([
    adminClient
      .from("customer_profiles")
      .select("company_name, telegram_link, language_preference, email_notifications, telegram_notifications")
      .eq("user_id", userId)
      .maybeSingle(),
    adminClient
      .from("wallet_accounts")
      .upsert({ user_id: userId }, { onConflict: "user_id" })
      .select("user_id, balance_cents")
      .single(),
    adminClient
      .from("wallet_transactions")
      .select("id, transaction_type, status, amount_cents, reference, order_id, metadata, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    adminClient
      .from("orders")
      .select("id, amount_cents, status, service_type, created_at")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false }),
    adminClient
      .from("invoices")
      .select("id, order_id, invoice_number, amount_cents, status, issued_at, course_code, course_name, course_slot, service_name")
      .eq("customer_id", userId)
      .order("issued_at", { ascending: false }),
    adminClient
      .from("worker_projects")
      .select("id, order_id, status, service_name, title, customer_visible_status, customer_visible_progress, created_at")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false }),
    adminClient
      .from("customer_notifications")
      .select("id, title, message, kind, is_read, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    adminClient
      .from("products")
      .select("id, slug, name, description, price_cents")
      .eq("is_published", true)
      .order("name"),
    adminClient
      .from("active_sessions")
      .select("id, device_info, ip_address, last_active_at")
      .eq("user_id", userId)
      .is("revoked_at", null)
      .order("last_active_at", { ascending: false }),
  ]);

  const queryError = [
    profileError,
    walletError,
    transactionsError,
    ordersError,
    invoicesError,
    projectsError,
    notificationsError,
    productsError,
    activeSessionsError,
  ].find((error) => error !== null);
  if (queryError) {
    return apiErrorResponse(queryError, "api/portals/customer/workspace", 500);
  }

  return NextResponse.json({
    customerId: userId,
    profile: profile ?? null,
    wallet: wallet ?? { user_id: userId, balance_cents: 0 },
    transactions: transactions ?? [],
    orders: orders ?? [],
    invoices: invoices ?? [],
    projects: projects ?? [],
    notifications: notifications ?? [],
    products: products ?? [],
    activeSessions: activeSessions ?? [],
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
