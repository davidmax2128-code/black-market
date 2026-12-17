import { CustomerWorkspaceClient } from "@/components/customer/CustomerWorkspaceClient";
import { getOptionalEnv } from "@/lib/env";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PortalShell } from "@/components/portals/PortalShell";
import {
  isCustomerWorkspaceTab,
  type CustomerWorkspaceTab,
} from "@/lib/customer/navigation";

export const dynamic = "force-dynamic";

export default async function CustomerPortalPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const params = await searchParams;
  const requestedTab = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const initialTab: CustomerWorkspaceTab = isCustomerWorkspaceTab(requestedTab)
    ? requestedTab
    : "dashboard";
  const context = await requirePortalPageAccess("CUSTOMER", "portal:customer");
  const adminClient = createSupabaseAdminClient();
  const userId = context.userId;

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
    console.error("Could not load data for the customer workspace.", queryError);
    throw new Error("Could not load the customer workspace. Please try again.");
  }

  const initialData = {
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
  };

  return (
    <PortalShell
      portal="CUSTOMER"
      portalTitle="Customer Workspace"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
      notificationCount={(notifications ?? []).filter((item) => !item.is_read).length}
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
