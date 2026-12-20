"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BadgeCheck,
  Clock3,
  Download,
  Loader2,
  ReceiptText,
  Search,
  WalletCards,
} from "lucide-react";
import { z } from "zod";
import type { FinanceLedgerTransaction } from "@/lib/payments/finance-dashboard";

interface DashboardSummary {
  reconciledRevenueCents: number;
  reconciledRefundsCents: number;
  reconciledExpensesCents: number;
  approvedPayoutsCents: number;
  pendingApprovalCents: number;
  completedWalletPaymentsCents: number;
  completedWalletPaymentCount: number;
  recentTransactions: FinanceLedgerTransaction[];
}

const dashboardResponseSchema = z.object({
  summary: z.object({
    reconciledRevenueCents: z.number(),
    reconciledRefundsCents: z.number(),
    reconciledExpensesCents: z.number(),
    approvedPayoutsCents: z.number(),
    pendingApprovalCents: z.number(),
    completedWalletPaymentsCents: z.number(),
    completedWalletPaymentCount: z.number(),
    recentTransactions: z.array(
      z.object({
        id: z.string(),
        transaction_type: z.enum(["REVENUE", "EXPENSE", "REFUND", "PAYOUT"]),
        reference_code: z.string(),
        amount_cents: z.number(),
        description: z.string(),
        status: z.enum([
          "RECORDED",
          "PENDING_APPROVAL",
          "APPROVED",
          "RECONCILED",
          "REJECTED",
        ]),
        created_at: z.string(),
      })
    ),
  }),
});

function formatMoney(amountCents: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

const cards = [
  {
    title: "Reconciled revenue",
    field: "reconciledRevenueCents",
    description: "Finance ledger revenue marked reconciled.",
    icon: ArrowDownLeft,
    color: "text-emerald-300",
  },
  {
    title: "Reconciled refunds",
    field: "reconciledRefundsCents",
    description: "Refund entries marked reconciled.",
    icon: ArrowUpRight,
    color: "text-amber-300",
  },
  {
    title: "Reconciled expenses",
    field: "reconciledExpensesCents",
    description: "Business expense entries marked reconciled.",
    icon: ReceiptText,
    color: "text-rose-300",
  },
  {
    title: "Approved payouts",
    field: "approvedPayoutsCents",
    description: "Payout entries approved, not proof of transfer.",
    icon: BadgeCheck,
    color: "text-cyan-300",
  },
] as const;

export function FinanceDashboard() {
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [typeFilter, setTypeFilter] = useState<
    "ALL" | FinanceLedgerTransaction["transaction_type"]
  >("ALL");

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      try {
        const response = await fetch("/api/portals/finance/dashboard", {
          cache: "no-store",
        });
        const data: unknown = await response.json();
        if (!active) return;
        if (!response.ok) {
          const errorMessage =
            typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof data.error === "string"
              ? data.error
              : null;
          setError(
            errorMessage ?? "Unable to load current Finance records."
          );
          return;
        }
        const parsed = dashboardResponseSchema.safeParse(data);
        if (!parsed.success) {
          setError("The Finance reporting service returned invalid data.");
          return;
        }
        setSummary(parsed.data.summary);
      } catch {
        if (active) setError("Unable to reach the Finance reporting service.");
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const recentTransactions = (summary?.recentTransactions ?? []).filter(
    (transaction) => {
      const query = searchText.trim().toLocaleLowerCase();
      const matchesSearch =
        !query ||
        `${transaction.reference_code} ${transaction.description} ${transaction.transaction_type} ${transaction.status}`
          .toLocaleLowerCase()
          .includes(query);
      return (
        matchesSearch &&
        (typeFilter === "ALL" || transaction.transaction_type === typeFilter)
      );
    }
  );

  function exportRecentTransactions() {
    const escapeCsv = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const rows = [
      ["Reference", "Type", "Description", "Status", "Amount INR", "Date"],
      ...recentTransactions.map((transaction) => [
        transaction.reference_code,
        transaction.transaction_type,
        transaction.description,
        transaction.status,
        (transaction.amount_cents / 100).toFixed(2),
        transaction.created_at,
      ]),
    ];
    const csv = rows.map((row) => row.map(escapeCsv).join(",")).join("\r\n");
    const objectUrl = URL.createObjectURL(
      new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" })
    );
    const downloadLink = document.createElement("a");
    downloadLink.href = objectUrl;
    downloadLink.download = "nexora-recent-finance-transactions.csv";
    downloadLink.click();
    URL.revokeObjectURL(objectUrl);
  }

  return (
    <div className="space-y-6">
      <section
        id="finance-reports"
        className="rounded-2xl border border-[#22D3EE]/20 bg-[#0B1120] p-6 shadow-xl sm:p-8"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              FINANCE OPERATIONS
            </p>
            <h1 className="mt-2 text-3xl font-semibold text-[#F8FAFC]">
              Financial overview
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-[#F8FAFC]/65">
              Figures below are read from existing Finance ledger and completed
              wallet-payment records. Wallet receipts are shown separately and
              are not added to reconciled revenue.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-amber-300/25 bg-amber-300/10 px-3 py-1.5 text-xs font-medium text-amber-100">
            <Clock3 className="h-3.5 w-3.5" />
            Gateway actions awaiting setup
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0B1120] p-6 text-sm text-[#F8FAFC]/70">
          <Loader2 className="h-4 w-4 animate-spin text-[#22D3EE]" />
          Loading verified financial records…
        </div>
      ) : summary ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map(({ title, field, description, icon: Icon, color }) => (
              <article
                key={field}
                className="rounded-2xl border border-white/10 bg-[#0B1120] p-5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm text-[#F8FAFC]/65">{title}</p>
                  <Icon className={`h-5 w-5 ${color}`} />
                </div>
                <p className="mt-4 text-2xl font-semibold text-[#F8FAFC]">
                  {formatMoney(summary[field])}
                </p>
                <p className="mt-2 text-xs leading-5 text-[#F8FAFC]/50">
                  {description}
                </p>
              </article>
            ))}
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <article className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <Clock3 className="h-4 w-4 text-amber-300" />
                Awaiting approval
              </div>
              <p className="mt-4 text-2xl font-semibold text-[#F8FAFC]">
                {formatMoney(summary.pendingApprovalCents)}
              </p>
              <p className="mt-2 text-xs leading-5 text-[#F8FAFC]/50">
                Pending entries are excluded from reconciled totals.
              </p>
            </article>
            <article className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F8FAFC]">
                <WalletCards className="h-4 w-4 text-[#22D3EE]" />
                Completed wallet purchases
              </div>
              <p className="mt-4 text-2xl font-semibold text-[#F8FAFC]">
                {formatMoney(summary.completedWalletPaymentsCents)}
              </p>
              <p className="mt-2 text-xs leading-5 text-[#F8FAFC]/50">
                {summary.completedWalletPaymentCount} completed wallet order
                payment
                {summary.completedWalletPaymentCount === 1 ? "" : "s"}.
                These are not gateway settlements.
              </p>
            </article>
          </section>

          <section
            id="finance-transactions"
            className="overflow-hidden rounded-2xl border border-white/10 bg-[#0B1120]"
          >
            <div className="border-b border-white/10 px-5 py-4">
              <h2 className="text-lg font-semibold text-[#F8FAFC]">
                Recent Finance ledger activity
              </h2>
              <p className="mt-1 text-xs text-[#F8FAFC]/50">
                Existing recorded transactions only. Corrections should be
                recorded as adjustments, not by overwriting history. Search
                and CSV export apply to the recent 20 rows shown here.
              </p>
            </div>
            <div className="grid gap-3 border-b border-white/10 p-4 sm:grid-cols-[minmax(0,1fr)_190px_auto]">
              <label
                htmlFor="finance-transaction-search"
                className="relative block"
              >
                <span className="sr-only">
                  Search recent transactions by reference, description, type,
                  or status
                </span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="finance-transaction-search"
                  type="search"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Search recent transactions"
                  className="nexora-input w-full rounded-xl px-10 text-sm text-[#F8FAFC] placeholder:text-[#94A3B8]"
                />
              </label>
              <label htmlFor="finance-transaction-type" className="sr-only">
                Filter transactions by type
              </label>
              <select
                id="finance-transaction-type"
                value={typeFilter}
                onChange={(event) => {
                  const value = event.target.value;
                  setTypeFilter(
                    value === "REVENUE" ||
                      value === "EXPENSE" ||
                      value === "REFUND" ||
                      value === "PAYOUT"
                      ? value
                      : "ALL"
                  );
                }}
                className="nexora-input rounded-xl px-3 text-sm text-[#F8FAFC]"
              >
                <option value="ALL">All transaction types</option>
                <option value="REVENUE">Revenue</option>
                <option value="EXPENSE">Expense</option>
                <option value="REFUND">Refund</option>
                <option value="PAYOUT">Payout</option>
              </select>
              <button
                type="button"
                onClick={exportRecentTransactions}
                disabled={recentTransactions.length === 0}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-[#F8FAFC] transition hover:border-[#22D3EE]/30 hover:bg-[#22D3EE]/[0.06] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                Export shown
              </button>
            </div>
            {summary.recentTransactions.length === 0 ? (
              <p className="px-5 py-8 text-sm text-[#F8FAFC]/55">
                No Finance ledger transactions have been recorded yet.
              </p>
            ) : recentTransactions.length === 0 ? (
              <p className="px-5 py-8 text-sm text-[#F8FAFC]/55">
                No recent transactions match these filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-white/[0.03] text-xs uppercase tracking-wider text-[#F8FAFC]/50">
                    <tr>
                      <th className="px-5 py-3 font-medium">Reference</th>
                      <th className="px-5 py-3 font-medium">Type</th>
                      <th className="px-5 py-3 font-medium">Description</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {recentTransactions.map((transaction) => (
                      <tr key={transaction.id}>
                        <td className="px-5 py-3 font-mono text-xs text-[#22D3EE]">
                          {transaction.reference_code}
                        </td>
                        <td className="px-5 py-3 text-[#F8FAFC]/80">
                          {transaction.transaction_type}
                        </td>
                        <td className="max-w-xs truncate px-5 py-3 text-[#F8FAFC]/65">
                          {transaction.description || "—"}
                        </td>
                        <td className="px-5 py-3">
                          <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-[#F8FAFC]/65">
                            {transaction.status.replaceAll("_", " ")}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-medium text-[#F8FAFC]">
                          {formatMoney(transaction.amount_cents)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
