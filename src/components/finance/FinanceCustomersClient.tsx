"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Search, ShieldCheck, Trash2 } from "lucide-react";
import { downloadCsv } from "@/lib/csv";

interface FinanceCustomer {
  id: string;
  full_name: string;
  email: string;
  phoneNumber: string | null;
  phoneStatus: string;
  orders: Array<{ id: string; orderStatus: string; paymentStatus: string }>;
}

function shortId(value: string) {
  return value.slice(0, 8).toUpperCase();
}

export function FinanceCustomersClient() {
  const [customers, setCustomers] = useState<FinanceCustomer[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/portals/finance/customers", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load Finance customer directory.");
        if (active) setCustomers(payload.customers ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load Finance customer directory.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleCustomers = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return customers.filter((customer) =>
      [
        customer.id,
        customer.full_name,
        customer.email,
        customer.phoneNumber,
        ...customer.orders.map((order) => order.id),
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle)
    );
  }, [customers, query]);

  async function removeCustomers(targetUserIds: string[]) {
    if (!targetUserIds.length) return;
    const deletingAll = targetUserIds.length === customers.length;
    if (!window.confirm(
      deletingAll
        ? `Delete all ${targetUserIds.length} customers from the active directory? This cannot be undone.`
        : "Delete this customer from the active directory? This cannot be undone."
    )) return;

    setBusyId(deletingAll ? "__all__" : targetUserIds[0]);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/finance/directory", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          deletingAll
            ? { role: "CUSTOMER", targetUserIds }
            : { role: "CUSTOMER", targetUserId: targetUserIds[0] }
        ),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not remove customer.");
      }
      setCustomers((current) =>
        deletingAll
          ? []
          : current.filter((customer) => customer.id !== targetUserIds[0])
      );
      setNotice("Customer directory record(s) removed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove customer.");
    } finally {
      setBusyId(null);
    }
  }

  async function exportCustomers() {
    if (!customers.length) return;
    if (!window.confirm("Download all Finance customer records and schedule them for deletion in 72 hours?")) return;

    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      const rows = [
        ["Customer ID", "Name", "Email", "Phone", "Phone status", "Orders"],
        ...customers.map((customer) => [
          customer.id,
          customer.full_name,
          customer.email,
          customer.phoneNumber,
          customer.phoneStatus,
          customer.orders.map((order) => order.id).join("; "),
        ]),
      ];
      downloadCsv(`finance-customer-directory-${new Date().toISOString().slice(0, 10)}.csv`, rows);

      const response = await fetch("/api/portals/finance/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "CUSTOMER", userIds: customers.map((customer) => customer.id) }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not schedule customer purge.");
      }
      setNotice("CSV downloaded. Customer records are scheduled for deletion in 72 hours.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export customer records.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">FINANCE</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Customer contact directory</h1>
          <p className="mt-1 text-sm text-white/55">Saved customer contact numbers and related order/payment statuses.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-white/50">{visibleCustomers.length} customers</span>
          <button type="button" disabled={exporting || !customers.length} onClick={() => void exportCustomers()} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white/75 disabled:opacity-50">
            <Download className="h-4 w-4" /> {exporting ? "Preparing…" : "Download CSV"}
          </button>
          <button type="button" disabled={busyId === "__all__" || !customers.length} onClick={() => void removeCustomers(customers.map((customer) => customer.id))} className="inline-flex items-center gap-2 rounded-xl border border-rose-300/25 px-3 py-2 text-sm text-rose-100 disabled:opacity-50">
            <Trash2 className="h-4 w-4" /> {busyId === "__all__" ? "Deleting…" : "Delete all"}
          </button>
        </div>
      </header>

      <label className="nexora-card relative block rounded-2xl p-4">
        <Search className="absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, email, phone, or order ID"
          className="w-full rounded-xl border border-white/10 bg-[#070B14] py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-cyan-300/50"
        />
      </label>

      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}
      {loading && <p className="text-sm text-white/55">Loading customer records…</p>}
      {!loading && !error && !visibleCustomers.length && (
        <p className="nexora-card rounded-2xl p-6 text-sm text-white/55">No customers match this search.</p>
      )}

      <div className="space-y-3">
        {visibleCustomers.map((customer) => (
          <article key={customer.id} className="nexora-card rounded-2xl p-4">
            <div className="grid gap-3 md:grid-cols-[1.3fr_1.2fr_1fr] md:items-center">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wide text-white/35">Customer name</span>
                <strong className="block text-sm text-white">{customer.full_name || "Unnamed customer"}</strong>
                <span className="mt-1 block text-xs text-white/50">{customer.email}</span>
                <span className="mt-1 block break-all font-mono text-[10px] leading-relaxed text-white/45">Customer ID {customer.id}</span>
              </div>
              <div>
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-white/35">Phone number</span>
                {customer.phoneNumber ? (
                  <>
                    <strong className={`block break-all text-sm ${customer.phoneStatus === "VERIFIED" ? "text-emerald-100" : "text-white/85"}`}>{customer.phoneNumber}</strong>
                    {customer.phoneStatus === "VERIFIED" ? (
                      <span className="mt-1 flex items-center gap-1 text-xs text-emerald-200/65"><ShieldCheck className="h-3.5 w-3.5" /> Verified</span>
                    ) : (
                      <span className="mt-1 block text-xs text-white/45">Saved · not verified</span>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-white/40">No phone number saved</span>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-white/55">{customer.orders.length} related orders</p>
                <button type="button" disabled={busyId === customer.id} onClick={() => void removeCustomers([customer.id])} className="inline-flex items-center gap-1 rounded-lg border border-rose-300/25 px-2.5 py-1.5 text-xs text-rose-100 disabled:opacity-50">
                  <Trash2 className="h-3.5 w-3.5" /> {busyId === customer.id ? "Deleting…" : "Delete"}
                </button>
              </div>
            </div>
            <div className="mt-4 border-t border-white/10 pt-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-white/45">Order/payment references</h2>
              <ul className="mt-2 flex flex-wrap gap-2">
                {customer.orders.map((order) => (
                  <li key={order.id} className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white/65">
                    Order {shortId(order.id)} · Order {order.orderStatus.replace(/_/g, " ")} · Payment {order.paymentStatus.replace(/_/g, " ")}
                  </li>
                ))}
                {!customer.orders.length && <li className="text-xs text-white/40">No orders linked.</li>}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
