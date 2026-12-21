import { CustomerWorkspaceClient } from "@/components/customer/CustomerWorkspaceClient";
import { getOptionalEnv } from "@/lib/env";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { redirect } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PortalShell } from "@/components/portals/PortalShell";
import {
  isCustomerWorkspaceTab,
  type CustomerWorkspaceTab,
} from "@/lib/customer/navigation";
import {
  attachCustomerPaymentDisplay,
  getCustomerPaymentDisplayByOrder,
} from "@/lib/customer/payment-display";

export const dynamic = "force-dynamic";

export default async function CustomerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const requestedTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  if (requestedTab === "wallet") redirect("/customer?tab=new-order");
  const initialTab: CustomerWorkspaceTab = isCustomerWorkspaceTab(requestedTab)
    ? requestedTab
    : "dashboard";
  const context = await requirePortalPageAccess("CUSTOMER", "portal:customer");
  const adminClient = createSupabaseAdminClient();
  const userId = context.userId;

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
      .upsert({ user_id: userId }, { onConflict: "user_id" })
      .select("user_id, balance_cents")
      .single(),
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
    console.error("Could not load data for the customer workspace.", queryError);
    throw new Error("Could not load the customer workspace. Please try again.");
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
    console.error(
      "Could not load customer payment status.",
      paymentDisplay.error
    );
    throw new Error("Could not load the customer workspace. Please try again.");
  }

  const initialData = {
    customerId: userId,
    profile: null,
    wallet: wallet ?? { user_id: userId, balance_cents: 0 },
    transactions: [],
    orders: attachCustomerPaymentDisplay(orders ?? [], paymentDisplay.details),
    invoices: attachCustomerPaymentDisplay(
      invoices ?? [],
      paymentDisplay.details,
      "order_id"
    ),
    projects: projects ?? [],
    notifications: notifications ?? [],
    products: products ?? [],
    activeSessions: [],
    dashboardSummary: {
      totalOrders: totalOrders ?? 0,
      activeOrders: activeOrders ?? 0,
      unreadNotifications: unreadNotifications ?? 0,
      productCount: productCount ?? 0,
    },
  };

  return (
    <PortalShell
      portal="CUSTOMER"
      portalTitle="Customer Workspace"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
      notificationCount={unreadNotifications ?? 0}
      initialCustomerTab={initialTab}
    >
      <CustomerWorkspaceClient
        initialData={initialData}
        email={context.email}
        fullName={context.profile.full_name}
        upiId={getOptionalEnv().NEXT_PUBLIC_UPI_ID ?? ""}
        initialTab={initialTab}
      />
    </PortalShell>
  );
}
