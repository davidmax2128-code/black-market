"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, ShieldCheck } from "lucide-react";

interface CustomerRecord {
  id: string;
  email: string;
  full_name: string;
  account_status: string;
  created_at: string;
  phone: {
    verifiedNumber: string | null;
    verifiedAt: string | null;
    pendingNumber: string | null;
    status: string;
  };
  orderCount: number;
  activeProjectCount: number;
  orders: Array<{ id: string; status: string; created_at: string }>;
  projects: Array<{
    id: string;
    order_id: string | null;
    title: string;
    status: string;
    created_at: string;
  }>;
  contactHistory: Array<{
    id: string;
    old_phone_number: string | null;
    new_phone_number: string;
    changed_at: string;
  }>;
}

function shortId(value: string) {
  return value.slice(0, 8).toUpperCase();
}

export function CustomerDirectoryClient() {
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/customers", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load customer directory.");
        if (active) setCustomers(payload.customers ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load customer directory.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredCustomers = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return customers.filter((customer) => {
      const verified = Boolean(customer.phone.verifiedNumber);
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "VERIFIED" && verified) ||
        (statusFilter === "UNVERIFIED" && !verified);
      const haystack = [
        customer.id,
        customer.full_name,
        customer.email,
        customer.phone.verifiedNumber,
        customer.phone.pendingNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      return matchesStatus && (!needle || haystack.includes(needle));
    });
  }, [customers, query, statusFilter]);

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">SUPER ADMIN</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Customer directory</h1>
          <p className="mt-1 text-sm text-white/55">Customer contact records, account status, purchases, and projects.</p>
        </div>
        <span className="text-sm text-white/50">{filteredCustomers.length} customers</span>
      </header>

      <div className="nexora-card grid gap-3 rounded-2xl p-4 sm:grid-cols-[1fr_200px]">
        <label className="relative block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search name, phone, customer ID, or email"
            className="w-full rounded-xl border border-white/10 bg-[#070B14] py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-violet-300/50"
          />
        </label>
        <label className="sr-only" htmlFor="customer-phone-filter">Phone verification status</label>
        <select
          id="customer-phone-filter"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm text-white"
        >
          <option value="ALL">All phone statuses</option>
          <option value="VERIFIED">Verified</option>
          <option value="UNVERIFIED">Unverified</option>
        </select>
      </div>

      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {loading && <p className="text-sm text-white/55">Loading customer records…</p>}
      {!loading && !error && !filteredCustomers.length && (
        <p className="nexora-card rounded-2xl p-6 text-sm text-white/55">No customers match this search.</p>
      )}

      <div className="space-y-3">
        {filteredCustomers.map((customer) => {
          const expanded = expandedId === customer.id;
          return (
            <article key={customer.id} className="nexora-card overflow-hidden rounded-2xl">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpandedId(expanded ? null : customer.id)}
                className="grid w-full gap-4 p-4 text-left md:grid-cols-[1.4fr_1.2fr_1fr_0.8fr_0.8fr_auto] md:items-center"
              >
                <span className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-white/35">Customer name</span>
                  <strong className="block truncate text-sm text-white">{customer.full_name || "Unnamed customer"}</strong>
                  <span className="mt-1 block truncate text-xs text-white/45">{customer.email}</span>
                  <span className="mt-1 block text-[11px] text-white/35">ID {shortId(customer.id)} · Joined {new Date(customer.created_at).toLocaleDateString()}</span>
                </span>
                <span>
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-white/35">Phone number</span>
                  {customer.phone.verifiedNumber ? (
                    <>
                      <strong className="block text-sm text-emerald-100">{customer.phone.verifiedNumber}</strong>
                      <span className="mt-1 flex items-center gap-1 text-xs text-emerald-200/65"><ShieldCheck className="h-3.5 w-3.5" /> Verified</span>
                    </>
                  ) : (
                    <>
                      <strong className="block text-sm text-amber-100">{customer.phone.pendingNumber ?? "No number submitted"}</strong>
                      <span className="mt-1 block text-xs text-amber-200/65">{customer.phone.status.replace(/_/g, " ")}</span>
                    </>
                  )}
                </span>
                <span className="text-xs text-white/65">{customer.orderCount} orders</span>
                <span className="text-xs text-white/65">{customer.activeProjectCount} active projects</span>
                <span className="text-xs text-white/65">{customer.account_status.replace(/_/g, " ")}</span>
                <span className="text-xs text-violet-200">{expanded ? "Close" : "Details"}</span>
              </button>

              {expanded && (
                <div className="grid gap-5 border-t border-white/10 bg-black/10 p-4 lg:grid-cols-3">
                  <section>
                    <h2 className="text-sm font-semibold text-white">Purchase history</h2>
                    <ul className="mt-2 space-y-2">
                      {customer.orders.map((order) => (
                        <li key={order.id} className="text-xs text-white/60">
                          Order {shortId(order.id)} · {order.status.replace(/_/g, " ")} · {new Date(order.created_at).toLocaleDateString()}
                        </li>
                      ))}
                      {!customer.orders.length && <li className="text-xs text-white/40">No orders.</li>}
                    </ul>
                  </section>
                  <section>
                    <h2 className="text-sm font-semibold text-white">Project history</h2>
                    <ul className="mt-2 space-y-2">
                      {customer.projects.map((project) => (
                        <li key={project.id} className="text-xs text-white/60">
                          {project.title} · {project.status.replace(/_/g, " ")} · Order {project.order_id ? shortId(project.order_id) : "—"}
                        </li>
                      ))}
                      {!customer.projects.length && <li className="text-xs text-white/40">No projects.</li>}
                    </ul>
                  </section>
                  <section>
                    <h2 className="text-sm font-semibold text-white">Verified contact changes</h2>
                    <ul className="mt-2 space-y-2">
                      {customer.contactHistory.map((change) => (
                        <li key={change.id} className="text-xs text-white/60">
                          {change.old_phone_number ?? "No previous number"} → {change.new_phone_number} · {new Date(change.changed_at).toLocaleString()}
                        </li>
                      ))}
                      {!customer.contactHistory.length && <li className="text-xs text-white/40">No verified changes.</li>}
                    </ul>
                  </section>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
