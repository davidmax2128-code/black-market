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
    console.error("Could not load projects for the customer workspace.", projectsError);
    throw new Error("Could not load the customer workspace. Please try again.");
  }

  const orderIds = (orders ?? []).map((order) => order.id);
  const [
    { data: historyRows },
    { data: messageRows },
    { data: fileRows },
    { data: ratingRows },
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

  const initialData = {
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
    orderHistory: historyRows ?? [],
    orderMessages: messageRows ?? [],
    orderFiles: fileRows ?? [],
    orderRatings: ratingRows ?? [],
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
