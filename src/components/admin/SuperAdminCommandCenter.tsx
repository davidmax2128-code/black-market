import {
  Activity,
  BriefcaseBusiness,
  CircleDollarSign,
  Clock3,
  Package,
  ShoppingBag,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  calculateFinanceDashboard,
  type FinanceLedgerTransaction,
} from "@/lib/payments/finance-dashboard";

const PAGE_SIZE = 1000;

interface RecentProject {
  id: string;
  title: string;
  status: string;
  updated_at: string;
}

interface DashboardActivity {
  id: string;
  source: string;
  label: string;
  status: string;
  createdAt: string;
  amountCents: number | null;
}

function formatMoney(amountCents: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

function DashboardError({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-100"
    >
      {children}
    </div>
  );
}

export async function SuperAdminCommandCenter() {
  const adminClient = createSupabaseAdminClient();
  const [
    customersResult,
    workersResult,
    productsResult,
    publishedProductsResult,
    projectsResult,
    completedProjectsResult,
    totalOrdersResult,
    ordersResult,
    supportTicketsResult,
    recentProjectsResult,
    completionReviewResult,
    approvedCompletionResult,
    payoutApprovalResult,
  ] = await Promise.all([
    adminClient
      .from("user_roles")
      .select("user_id", { count: "exact", head: true })
      .eq("role", "CUSTOMER"),
    adminClient
      .from("user_roles")
      .select("user_id", { count: "exact", head: true })
      .eq("role", "WORKER"),
    adminClient
      .from("products")
      .select("id", { count: "exact", head: true }),
    adminClient
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true),
    adminClient
      .from("worker_projects")
      .select("id", { count: "exact", head: true })
      .in("status", ["ASSIGNED", "IN_PROGRESS", "IN_REVIEW"]),
    adminClient
      .from("worker_projects")
      .select("id", { count: "exact", head: true })
      .eq("status", "COMPLETED"),
    adminClient
      .from("orders")
      .select("id", { count: "exact", head: true }),
    adminClient
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "PENDING"),
    adminClient
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["OPEN", "IN_PROGRESS"]),
    adminClient
      .from("worker_projects")
      .select("id, title, status, updated_at")
      .order("updated_at", { ascending: false })
      .limit(5)
      .returns<RecentProject[]>(),
    adminClient
      .from("project_completion_submissions")
      .select("id", { count: "exact", head: true })
      .in("status", ["SUBMITTED", "UNDER_REVIEW"]),
    adminClient
      .from("project_completion_submissions")
      .select("id", { count: "exact", head: true })
      .in("status", ["APPROVED", "DELIVERED", "CLOSED"]),
    adminClient
      .from("worker_payouts")
      .select("id", { count: "exact", head: true })
      .eq("status", "AWAITING_APPROVAL"),
  ]);
  const completionMetricsError = [
    completionReviewResult.error,
    approvedCompletionResult.error,
    payoutApprovalResult.error,
  ].find(Boolean);

  const countError = [
    customersResult.error,
    workersResult.error,
    productsResult.error,
    publishedProductsResult.error,
    projectsResult.error,
    completedProjectsResult.error,
    totalOrdersResult.error,
    ordersResult.error,
    supportTicketsResult.error,
    recentProjectsResult.error,
  ].find(Boolean);

  if (countError) {
    return (
      <DashboardError>
        Unable to load Super Admin business counts: {countError.message}
      </DashboardError>
    );
  }

  const transactions: FinanceLedgerTransaction[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await adminClient
      .from("financial_transactions")
      .select(
        "id, transaction_type, reference_code, amount_cents, description, status, created_at"
      )
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) {
      return (
        <DashboardError>
          Unable to load the existing financial ledger: {error.message}
        </DashboardError>
      );
    }
    transactions.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }

  const walletPayments: Array<{ amount_cents: number }> = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await adminClient
      .from("wallet_transactions")
      .select("amount_cents")
      .eq("transaction_type", "ORDER_PAYMENT")
      .eq("status", "COMPLETED")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) {
      return (
        <DashboardError>
          Unable to load completed wallet purchases: {error.message}
        </DashboardError>
      );
    }
    walletPayments.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }

  const summary = calculateFinanceDashboard(transactions, walletPayments);
  const pendingCompensationCents = transactions
    .filter(
      (transaction) =>
        transaction.transaction_type === "PAYOUT" &&
        (transaction.status === "PENDING_APPROVAL" ||
          transaction.status === "APPROVED")
    )
    .reduce((total, transaction) => total + transaction.amount_cents, 0);

  const counts = [
    {
      label: "Customers",
      value: customersResult.count ?? 0,
      icon: Users,
      color: "text-cyan-300",
    },
    {
      label: "Workers",
      value: workersResult.count ?? 0,
      icon: BriefcaseBusiness,
      color: "text-violet-300",
    },
    {
      label: "Products",
      value: productsResult.count ?? 0,
      icon: Package,
      color: "text-blue-300",
    },
    {
      label: "Published products",
      value: publishedProductsResult.count ?? 0,
      icon: Package,
      color: "text-emerald-300",
    },
    {
      label: "Active projects",
      value: projectsResult.count ?? 0,
      icon: Activity,
      color: "text-cyan-300",
    },
    {
      label: "Completed projects",
      value: completedProjectsResult.count ?? 0,
      icon: Activity,
      color: "text-emerald-300",
    },
    {
      label: "Total orders",
      value: totalOrdersResult.count ?? 0,
      icon: ShoppingBag,
      color: "text-blue-300",
    },
    {
      label: "Pending orders",
      value: ordersResult.count ?? 0,
      icon: Clock3,
      color: "text-amber-300",
    },
    {
      label: "Open support tickets",
      value: supportTicketsResult.count ?? 0,
      icon: Activity,
      color: "text-rose-300",
    },
    ...(!completionMetricsError
      ? [
          {
            label: "Completions awaiting review",
            value: completionReviewResult.count ?? 0,
            icon: Activity,
            color: "text-amber-300",
          },
          {
            label: "Approved completions",
            value: approvedCompletionResult.count ?? 0,
            icon: Package,
            color: "text-emerald-300",
          },
          {
            label: "Payout records awaiting approval",
            value: payoutApprovalResult.count ?? 0,
            icon: CircleDollarSign,
            color: "text-violet-300",
          },
        ]
      : []),
  ];

  const financialCards = [
    {
      label: "Reconciled revenue",
      value: summary.reconciledRevenueCents,
      detail: "Existing Finance records marked reconciled.",
    },
    {
      label: "Completed refunds",
      value: summary.reconciledRefundsCents,
      detail: "Refund entries marked reconciled.",
    },
    {
      label: "Reconciled expenses",
      value: summary.reconciledExpensesCents,
      detail: "Expense entries marked reconciled.",
    },
    {
      label: "Approved payout records",
      value: summary.approvedPayoutsCents,
      detail: "Approved records do not confirm a bank transfer.",
    },
    {
      label: "Pending payout / compensation",
      value: pendingCompensationCents,
      detail: "Existing payout records awaiting approval or reconciliation.",
    },
    {
      label: "Completed wallet purchases",
      value: summary.completedWalletPaymentsCents,
      detail: "Legacy wallet records; not gateway settlement.",
    },
  ];

  const activities: DashboardActivity[] = [
    ...summary.recentTransactions.map((transaction) => ({
      id: transaction.id,
      source: "Finance",
      label: `${transaction.transaction_type} · ${transaction.reference_code}`,
      status: transaction.status,
      createdAt: transaction.created_at,
      amountCents: transaction.amount_cents,
    })),
    ...(recentProjectsResult.data ?? []).map((project) => ({
      id: project.id,
      source: "Project",
      label: project.title,
      status: project.status,
      createdAt: project.updated_at,
      amountCents: null,
    })),
  ]
    .sort(
      (left, right) =>
        new Date(right.createdAt).getTime() -
        new Date(left.createdAt).getTime()
    )
    .slice(0, 12);

  return (
    <div className="space-y-8">
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
          SUPER ADMIN · LIVE DATABASE RECORDS
        </p>
        <h2 className="mt-2 text-2xl font-semibold text-[#F8FAFC]">
          Command center
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[#F8FAFC]/65">
          Current business records from Black Market. Wallet purchases and
          reconciled ledger amounts are kept separate; this view cannot
          initiate payments or transfers.
        </p>
      </section>

      <section
        aria-label="Business counts"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {counts.map(({ label, value, icon: Icon, color }) => (
          <article
            key={label}
            className="rounded-2xl border border-white/10 bg-[#0B1120] p-5"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#F8FAFC]/65">{label}</p>
              <Icon className={`h-5 w-5 ${color}`} />
            </div>
            <p className="mt-4 text-3xl font-semibold text-[#F8FAFC]">{value}</p>
          </article>
        ))}
      </section>
      {completionMetricsError && (
        <DashboardError>
          Completion metrics are unavailable: {completionMetricsError.message}. Apply the reviewed completion-tracking migration before enabling this workflow.
        </DashboardError>
      )}

      <section aria-labelledby="admin-finance-heading">
        <div className="mb-4">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
            FINANCIAL SNAPSHOT
          </p>
          <h2
            id="admin-finance-heading"
            className="mt-1 text-xl font-semibold text-[#F8FAFC]"
          >
            Existing finance records
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {financialCards.map(({ label, value, detail }) => (
            <article
              key={label}
              className="rounded-2xl border border-white/10 bg-[#0B1120] p-5"
            >
              <div className="flex items-center gap-2 text-sm text-[#F8FAFC]/65">
                <CircleDollarSign className="h-4 w-4 text-[#22D3EE]" />
                {label}
              </div>
              <p className="mt-4 text-2xl font-semibold text-[#F8FAFC]">
                {formatMoney(value)}
              </p>
              <p className="mt-2 text-xs leading-5 text-[#F8FAFC]/50">
                {detail}
              </p>
            </article>
          ))}
        </div>
        <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm leading-6 text-amber-100/85">
          Gateway checkout, refunds, and payout execution remain disabled until
          the financial schema is applied and an eligible adult business owner
          completes the payment provider setup.
        </p>
      </section>

      <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#0B1120]">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
              AUDITABLE ACTIVITY
            </p>
            <h2 className="mt-1 text-lg font-semibold text-[#F8FAFC]">
              Recent business activities
            </h2>
          </div>
          <span className="text-xs text-[#F8FAFC]/45">
            {activities.length} shown
          </span>
        </div>
        {activities.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[#F8FAFC]/55">
            No recent business activity is recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-white/[0.03] text-xs uppercase tracking-wider text-[#F8FAFC]/50">
                <tr>
                  <th className="px-5 py-3 font-medium">Source</th>
                  <th className="px-5 py-3 font-medium">Activity</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {activities.map((activity) => (
                  <tr key={`${activity.source}-${activity.id}`}>
                    <td className="px-5 py-3 text-xs text-[#94A3B8]">
                      {activity.source}
                    </td>
                    <td className="px-5 py-3 text-[#F8FAFC]/80">
                      {activity.label}
                    </td>
                    <td className="px-5 py-3 text-[#F8FAFC]/65">
                      {activity.status.replaceAll("_", " ")}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#F8FAFC]/55">
                      {new Date(activity.createdAt).toLocaleDateString("en-IN")}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-[#F8FAFC]">
                      {activity.amountCents === null
                        ? "—"
                        : formatMoney(activity.amountCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
