import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { removeDirectoryAccount } from "@/lib/admin/directory-removal";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "portal:security",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = createSupabaseAdminClient();
  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("user_id")
    .eq("role", "CUSTOMER")
    .order("assigned_at", { ascending: false })
    .limit(1000);
  if (roleError) {
    return NextResponse.json({ error: "Could not load customer accounts." }, { status: 500 });
  }

  const customerIds = (roleRows ?? []).map((row) => row.user_id);
  if (!customerIds.length) {
    return NextResponse.json(
      { customers: [] },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  }

  const [profilesResult, contactsResult, pendingResult, requestsResult, historyResult, ordersResult, projectsResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, full_name, account_status, created_at")
        .in("id", customerIds)
        .order("created_at", { ascending: false }),
      supabase
        .from("customer_contact_details")
        .select("customer_id, phone_number, phone_verified_at")
        .in("customer_id", customerIds),
      supabase
        .from("customer_phone_pending")
        .select("customer_id, phone_number, submitted_at")
        .in("customer_id", customerIds),
      supabase
        .from("customer_phone_verification_requests")
        .select("id, customer_id, phone_number, status, created_at")
        .in("customer_id", customerIds)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase
        .from("customer_contact_change_history")
        .select("id, customer_id, old_phone_number, new_phone_number, changed_at")
        .in("customer_id", customerIds)
        .order("changed_at", { ascending: false })
        .limit(5000),
      supabase
        .from("orders")
        .select("id, customer_id, status, created_at")
        .in("customer_id", customerIds)
        .order("created_at", { ascending: false })
        .limit(5000),
      supabase
        .from("worker_projects")
        .select("id, customer_id, order_id, title, status, created_at")
        .in("customer_id", customerIds)
        .order("created_at", { ascending: false })
        .limit(5000),
    ]);

  const failed = [
    profilesResult,
    contactsResult,
    pendingResult,
    requestsResult,
    historyResult,
    ordersResult,
    projectsResult,
  ].find((result) => result.error);
  if (failed?.error) {
    return NextResponse.json({ error: "Could not load customer directory records." }, { status: 500 });
  }

  const contacts = new Map((contactsResult.data ?? []).map((row) => [row.customer_id, row]));
  const pending = new Map((pendingResult.data ?? []).map((row) => [row.customer_id, row]));
  const latestRequests = new Map<string, NonNullable<typeof requestsResult.data>[number]>();
  const historyByCustomer = new Map<string, NonNullable<typeof historyResult.data>>();
  const ordersByCustomer = new Map<string, NonNullable<typeof ordersResult.data>>();
  const projectsByCustomer = new Map<string, NonNullable<typeof projectsResult.data>>();
  for (const request of requestsResult.data ?? []) {
    if (!latestRequests.has(request.customer_id)) latestRequests.set(request.customer_id, request);
  }
  for (const change of historyResult.data ?? []) {
    const history = historyByCustomer.get(change.customer_id) ?? [];
    history.push(change);
    historyByCustomer.set(change.customer_id, history);
  }
  for (const order of ordersResult.data ?? []) {
    const orders = ordersByCustomer.get(order.customer_id) ?? [];
    orders.push(order);
    ordersByCustomer.set(order.customer_id, orders);
  }
  for (const project of projectsResult.data ?? []) {
    const projects = projectsByCustomer.get(project.customer_id) ?? [];
    projects.push(project);
    projectsByCustomer.set(project.customer_id, projects);
  }

  const customers = (profilesResult.data ?? []).map((profile) => {
    const contact = contacts.get(profile.id);
    const latestRequest = latestRequests.get(profile.id);
    const customerOrders = ordersByCustomer.get(profile.id) ?? [];
    const customerProjects = projectsByCustomer.get(profile.id) ?? [];
    return {
      ...profile,
      phone: {
        number: contact?.phone_number ?? pending.get(profile.id)?.phone_number ?? null,
        verifiedAt: contact?.phone_verified_at ?? null,
        status: contact?.phone_verified_at
          ? "VERIFIED"
          : contact?.phone_number || pending.has(profile.id)
            ? "SAVED_UNVERIFIED"
            : latestRequest?.status ?? "NOT_PROVIDED",
      },
      orderCount: customerOrders.length,
      activeProjectCount: customerProjects.filter(
        (project) => !["COMPLETED"].includes(project.status)
      ).length,
      orders: customerOrders.map(({ id, status, created_at }) => ({ id, status, created_at })),
      projects: customerProjects.map(({ id, order_id, title, status, created_at }) => ({
        id,
        order_id,
        title,
        status,
        created_at,
      })),
      contactHistory: historyByCustomer.get(profile.id) ?? [],
      accountStatus: profile.account_status,
    };
  });

  const viewedCustomerIds = Array.from(
    new Set([
      ...(contactsResult.data ?? []).map((contact) => contact.customer_id),
      ...(pendingResult.data ?? []).map((contact) => contact.customer_id),
    ])
  );
  if (viewedCustomerIds.length) {
    const { error: accessLogError } = await supabase
      .from("customer_contact_access_logs")
      .insert(
      viewedCustomerIds.map((customerId) => ({
        customer_id: customerId,
        actor_id: decision.context.userId,
        actor_role: "SUPER_ADMIN",
        access_context: "ADMIN_DIRECTORY",
      }))
    );
    if (accessLogError) {
      return NextResponse.json({ error: "Customer contact access could not be audited." }, { status: 500 });
    }
  }

  return NextResponse.json(
    { customers },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function DELETE(request: Request) {
  return removeDirectoryAccount(request, "CUSTOMER");
}
