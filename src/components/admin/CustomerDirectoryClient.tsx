"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Search, Trash2, UserRoundX } from "lucide-react";
import { downloadAndScheduleDirectoryCsv } from "@/lib/csv";

interface CustomerRecord {
  id: string;
  email: string;
  full_name: string;
  account_status: string;
  created_at: string;
  phone: {
    number: string | null;
    status?: string;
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
  const [exporting, setExporting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
      const hasPhoneNumber = Boolean(customer.phone.number);
      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "SAVED" && hasPhoneNumber) ||
        (statusFilter === "NOT_SAVED" && !hasPhoneNumber);
      const haystack = [
        customer.id,
        customer.full_name,
        customer.email,
        customer.phone.number,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      return matchesStatus && (!needle || haystack.includes(needle));
    });
  }, [customers, query, statusFilter]);

  async function exportCustomers() {
    if (!customers.length) return;
    if (!window.confirm(
      "Download all customer records? This permanently deletes each exported customer's account and all linked order, finance, project, work, and audit records within 48 hours. This cannot be undone."
    )) {
      return;
    }

    const rows = [
      ["Customer ID", "Name", "Email", "Phone", "Phone status", "Account status", "Joined", "Orders", "Active projects", "Orders (JSON)", "Projects (JSON)", "Contact history (JSON)"],
      ...customers.map((customer) => [
        customer.id,
        customer.full_name,
        customer.email,
        customer.phone.number,
        customer.phone.status,
        customer.account_status,
        customer.created_at,
        customer.orderCount,
        customer.activeProjectCount,
        JSON.stringify(customer.orders),
        JSON.stringify(customer.projects),
        JSON.stringify(customer.contactHistory),
      ]),
    ];
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      await downloadAndScheduleDirectoryCsv(
        "CUSTOMER",
        customers.map((customer) => customer.id),
        `customer-directory-${new Date().toISOString().slice(0, 10)}.csv`,
        rows
      );
      setNotice("Customer CSV downloaded. All exported customer data is scheduled for permanent deletion within 48 hours.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export customer records.");
    } finally {
      setExporting(false);
    }
  }

  async function removeCustomer(customer: CustomerRecord) {
    const name = customer.full_name || customer.email;
    if (!window.confirm(
      `Delete ${name} from the active customer directory and revoke portal access? Active projects will be archived from customer and worker portals, while invoices, payments, orders, and project history are retained.`
    )) {
      return;
    }

    setDeletingId(customer.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/customers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: customer.id }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not remove customer.");
      }
      setCustomers((current) => current.filter((item) => item.id !== customer.id));
      setExpandedId((current) => current === customer.id ? null : current);
      setNotice(`${name} was deleted from the active directory. Historical records were retained.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove customer.");
    } finally {
      setDeletingId(null);
    }
  }

  async function removeAllCustomers() {
    if (!customers.length) return;
    if (!window.confirm(
      `Delete all ${customers.length} customers from the active directory? This revokes their portal access and retains historical financial and work records. This cannot be undone.`
    )) {
      return;
    }

    setDeletingAll(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/customers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserIds: customers.map((customer) => customer.id) }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not remove all customers.");
      }
      setCustomers([]);
      setExpandedId(null);
      setNotice(`${payload.removedCount ?? customers.length} customers were deleted from the active directory. Historical records were retained.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove all customers.");
    } finally {
      setDeletingAll(false);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">SUPER ADMIN</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Customer directory</h1>
          <p className="mt-1 text-sm text-white/55">Customer contact records, account status, purchases, and projects.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-white/50">{filteredCustomers.length} customers</span>
          <button type="button" disabled={deletingAll || !customers.length} onClick={() => void removeAllCustomers()} className="inline-flex items-center gap-2 rounded-xl border border-rose-300/25 px-3 py-2 text-sm text-rose-100 hover:bg-rose-300/10 disabled:opacity-50">
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {deletingAll ? "Deleting…" : "Delete all"}
          </button>
          <button type="button" disabled={exporting || !customers.length} onClick={() => void exportCustomers()} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white/75 hover:bg-white/5 disabled:opacity-50">
            <Download className="h-4 w-4" aria-hidden="true" />
            {exporting ? "Preparing export…" : "Download CSV"}
          </button>
        </div>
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
        <label className="sr-only" htmlFor="customer-phone-filter">Phone number status</label>
        <select
          id="customer-phone-filter"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className="rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm text-white"
        >
          <option value="ALL">All phone numbers</option>
          <option value="SAVED">Number saved</option>
          <option value="NOT_SAVED">No number saved</option>
        </select>
      </div>

      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}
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
                className="grid w-full grid-cols-1 gap-4 p-4 text-left sm:grid-cols-2 sm:p-5"
              >
                <span className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase tracking-wide text-white/35">Customer name</span>
                  <strong className="block truncate text-sm text-white">{customer.full_name || "Unnamed customer"}</strong>
                  <span className="mt-1 block truncate text-xs text-white/45">{customer.email}</span>
                  <span className="mt-1 block break-all font-mono text-[10px] leading-relaxed text-white/45">Customer ID {customer.id}</span>
                  <span className="mt-1 block text-[11px] text-white/35">Joined {new Date(customer.created_at).toLocaleDateString()}</span>
                </span>
                <span className="min-w-0 self-center">
                  <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-white/35">Phone number</span>
                  {customer.phone.number ? (
                    <>
                      <strong className="block break-all text-sm text-white/85">{customer.phone.number}</strong>
                      <span className="mt-1 block text-xs text-emerald-200/65">Saved</span>
                    </>
                  ) : (
                    <strong className="block text-sm text-white/60">No number saved</strong>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-white/5 pt-3 text-xs text-white/65 sm:col-span-2">
                  <span><strong className="text-white">{customer.orderCount}</strong> orders</span>
                  <span><strong className="text-white">{customer.activeProjectCount}</strong> active projects</span>
                  <span className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-white/70">{customer.account_status.replace(/_/g, " ")}</span>
                  <span className="ml-auto font-medium text-violet-200">{expanded ? "Close details" : "View details"}</span>
                </span>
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
                    <h2 className="text-sm font-semibold text-white">Contact changes</h2>
                    <ul className="mt-2 space-y-2">
                      {customer.contactHistory.map((change) => (
                        <li key={change.id} className="text-xs text-white/60">
                          {change.old_phone_number ?? "No previous number"} → {change.new_phone_number} · {new Date(change.changed_at).toLocaleString()}
                        </li>
                      ))}
                      {!customer.contactHistory.length && <li className="text-xs text-white/40">No contact changes.</li>}
                    </ul>
                  </section>
                </div>
              )}
              <div className="flex justify-end border-t border-white/5 px-4 py-3 sm:px-5">
                <button
                  type="button"
                  disabled={deletingId === customer.id}
                  onClick={() => void removeCustomer(customer)}
                  className="inline-flex items-center gap-2 rounded-lg border border-rose-300/20 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-300/10 disabled:opacity-50"
                >
                  <UserRoundX className="h-4 w-4" aria-hidden="true" />
                  {deletingId === customer.id ? "Deleting…" : "Delete customer"}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
