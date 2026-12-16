import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "FINANCE",
    requiredPermission: "finance:reports",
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

  const [profilesResult, contactsResult, pendingResult, ordersResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, email, full_name")
      .in("id", customerIds)
      .order("full_name", { ascending: true }),
    supabase
      .from("customer_contact_details")
      .select("customer_id, phone_number, phone_verified_at")
      .in("customer_id", customerIds),
    supabase
      .from("customer_phone_pending")
      .select("customer_id, phone_number")
      .in("customer_id", customerIds),
    supabase
      .from("orders")
      .select("id, customer_id, status, created_at")
      .in("customer_id", customerIds)
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);
  if (
    profilesResult.error ||
    contactsResult.error ||
    pendingResult.error ||
    ordersResult.error
  ) {
    return NextResponse.json({ error: "Could not load Finance customer records." }, { status: 500 });
  }

  const orderIds = (ordersResult.data ?? []).map((order) => order.id);
  const paymentsResult = orderIds.length
    ? await supabase
        .from("customer_payments")
        .select("order_id, status, created_at")
        .in("order_id", orderIds)
        .order("created_at", { ascending: false })
        .limit(5000)
    : { data: [], error: null };
  if (paymentsResult.error) {
    return NextResponse.json({ error: "Could not load customer payment statuses." }, { status: 500 });
  }

  const contacts = new Map((contactsResult.data ?? []).map((contact) => [contact.customer_id, contact]));
  const pendingPhones = new Map(
    (pendingResult.data ?? []).map((contact) => [contact.customer_id, contact.phone_number])
  );
  const paymentsByOrder = new Map<string, NonNullable<typeof paymentsResult.data>[number]>();
  for (const payment of paymentsResult.data ?? []) {
    if (!paymentsByOrder.has(payment.order_id)) paymentsByOrder.set(payment.order_id, payment);
  }
  const ordersByCustomer = new Map<string, NonNullable<typeof ordersResult.data>>();
  for (const order of ordersResult.data ?? []) {
    const orders = ordersByCustomer.get(order.customer_id) ?? [];
    orders.push(order);
    ordersByCustomer.set(order.customer_id, orders);
  }

  const customers = (profilesResult.data ?? []).map((profile) => {
    const contact = contacts.get(profile.id);
    const orders = ordersByCustomer.get(profile.id) ?? [];
    return {
      id: profile.id,
      full_name: profile.full_name,
      email: profile.email,
      phoneNumber: contact?.phone_number ?? pendingPhones.get(profile.id) ?? null,
      phoneStatus: contact?.phone_verified_at
        ? "VERIFIED"
        : contact?.phone_number || pendingPhones.has(profile.id)
          ? "SAVED_UNVERIFIED"
          : "NOT_PROVIDED",
      orders: orders.map((order) => ({
        id: order.id,
        orderStatus: order.status,
        paymentStatus: paymentsByOrder.get(order.id)?.status ?? order.status,
      })),
    };
  });

  const accessedCustomerIds = Array.from(
    new Set([
      ...(contactsResult.data ?? [])
        .filter((contact) => contact.phone_number)
        .map((contact) => contact.customer_id),
      ...(pendingResult.data ?? [])
        .filter((contact) => contact.phone_number)
        .map((contact) => contact.customer_id),
    ])
  );
  if (accessedCustomerIds.length) {
    const { error: accessLogError } = await supabase
      .from("customer_contact_access_logs")
      .insert(
        accessedCustomerIds.map((customerId) => ({
          customer_id: customerId,
          actor_id: decision.context.userId,
          actor_role: "FINANCE",
          access_context: "FINANCE_DIRECTORY",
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
