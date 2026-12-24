"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { downloadCsv } from "@/lib/csv";
import {
  buildCompletedWorkCsvRows,
  buildCompletedWorkJsonRecords,
} from "@/lib/finance/completed-work-csv";

interface FinanceCompletion {
  id: string;
  project_id: string;
  order_id: string;
  customer_id: string;
  worker_id: string;
  project_title_snapshot: string;
  service_name_snapshot: string;
  completion_date: string;
  completion_description: string;
  tasks_completed: string;
  status: string;
  attempt_number: number;
  submitted_at: string;
  delivered_at: string | null;
  archived_at: string | null;
  project: { id: string; title: string; service_name: string; status: string } | null;
  order: { id: string; amount_cents: number; currency: string; status: string } | null;
  product: {
    id: string;
    name: string;
    slug: string;
    description: string;
    short_description: string;
    price_cents: number;
  } | null;
  customer: { id: string; full_name: string; email: string } | null;
  worker: { id: string; full_name: string; email: string } | null;
  compensation: {
    compensation_model: string;
    amount_cents: number;
    currency: string;
    terms: Record<string, unknown>;
    approved_by: string | null;
  } | null;
  claim: {
    id: string;
    amount_cents: number;
    currency: string;
    status: string;
    verified_by: string | null;
    approved_by: string | null;
    paid_at: string | null;
  } | null;
  payout: {
    id: string;
    amount_cents: number;
    currency: string;
    status: string;
    provider_reference: string | null;
    paid_at: string | null;
  } | null;
  paymentStatus: "VERIFIED" | "NOT_VERIFIED";
  deliverables: Array<{
    id: string;
    file_name: string;
    file_size_bytes: number;
    review_status: string;
    version_number: number;
  }>;
}

function money(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

function downloadJson(filename: string, value: unknown) {
  const blob = new Blob([JSON.stringify(value, null, 2)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function moneyByCurrency(
  records: FinanceCompletion[],
  matches: (record: FinanceCompletion) => boolean,
  amount: (record: FinanceCompletion) => { amountCents: number; currency: string } | null
) {
  const totals = new Map<string, number>();
  for (const record of records) {
    if (!matches(record)) continue;
    const value = amount(record);
    if (value) {
      totals.set(value.currency, (totals.get(value.currency) ?? 0) + value.amountCents);
    }
  }
  return totals.size
    ? [...totals.entries()].map(([currency, cents]) => money(cents, currency)).join(" · ")
    : money(0, "INR");
}

export function FinanceCompletedWorkClient() {
  const router = useRouter();
  const [records, setRecords] = useState<FinanceCompletion[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [paymentStatus, setPaymentStatus] = useState("ALL");
  const [payoutStatus, setPayoutStatus] = useState("ALL");
  const [showArchived, setShowArchived] = useState(false);
  const [payoutReferences, setPayoutReferences] = useState<Record<string, string>>({});
  const loadRequestId = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/portals/finance/completed-work${showArchived ? "?archived=true" : ""}`
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load completion records.");
      }
      if (requestId === loadRequestId.current) {
        setRecords(payload.submissions ?? []);
      }
    } catch (cause) {
      if (requestId === loadRequestId.current) {
        setError(cause instanceof Error ? cause.message : "Could not load completion records.");
      }
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [showArchived]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleRecords = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return records.filter((record) => {
      const searchable = [
        record.id,
        record.project_id,
        record.order_id,
        record.project_title_snapshot,
        record.service_name_snapshot,
        record.product?.name,
        record.customer?.full_name,
        record.customer?.email,
        record.worker?.full_name,
        record.worker?.email,
        record.worker_id,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase();
      return (
        (!query || searchable.includes(query)) &&
        (status === "ALL" || record.status === status) &&
        (paymentStatus === "ALL" || record.paymentStatus === paymentStatus) &&
        (payoutStatus === "ALL" ||
          (record.payout?.status ?? "NOT_PREPARED") === payoutStatus)
      );
    });
  }, [records, search, status, paymentStatus, payoutStatus]);
  const completedWorkCsvRows = useMemo(
    () => buildCompletedWorkCsvRows(visibleRecords),
    [visibleRecords]
  );
  const completedWorkJsonRecords = useMemo(
    () => buildCompletedWorkJsonRecords(visibleRecords),
    [visibleRecords]
  );

  async function act(action: "VERIFY_COMPENSATION" | "PREPARE_PAYOUT", claimId: string) {
    const key = `${action}-${claimId}`;
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/finance/completed-work", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, claimId }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Finance action failed.");
      }
      setNotice(
        action === "VERIFY_COMPENSATION"
          ? "Compensation verified; payout approval is still required."
          : "Payout record prepared for Super Admin approval. No transfer was made."
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Finance action failed.");
    } finally {
      setBusy(null);
    }
  }

  async function archive(
    action: "ARCHIVE_SUBMISSION" | "ARCHIVE_ALL_SUBMISSIONS" | "RESTORE_SUBMISSION",
    submissionId?: string
  ) {
    if (
      action === "ARCHIVE_SUBMISSION" &&
      !window.confirm(
        "Delete this completion record from the active list? It will be archived and can be restored."
      )
    ) {
      return;
    }
    if (
      action === "ARCHIVE_ALL_SUBMISSIONS" &&
      !window.confirm(
        "Delete all active Finance completion records from this list? They will be archived, not permanently erased, and can be restored from Archived records."
      )
    ) {
      return;
    }

    const key = action === "ARCHIVE_ALL_SUBMISSIONS" ? action : `${action}-${submissionId}`;
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/finance/completed-work", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...(submissionId ? { submissionId } : {}) }),
      });
      const payload = await response.json();
      if (payload.code === "MFA_STEPUP_REQUIRED") {
        router.push(
          `/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`
        );
        return;
      }
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not update completion records.");
      }
      setNotice(
        action === "RESTORE_SUBMISSION"
          ? "Completion record restored."
          : action === "ARCHIVE_ALL_SUBMISSIONS"
            ? `Archived ${payload.archivedCount} completion record(s).`
            : "Completion record archived. Restore it from Archived records."
      );
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update completion records.");
    } finally {
      setBusy(null);
    }
  }

  async function recordPayoutAsPaid(payoutId: string) {
    const providerReference = payoutReferences[payoutId]?.trim() ?? "";
    if (providerReference.length < 3) {
      setError("Enter the bank or payment transfer reference first.");
      return;
    }
    if (
      !window.confirm(
        "Confirm that this transfer has already been completed outside this app. This action only records the payment; it does not send money."
      )
    ) {
      return;
    }

    const key = `RECORD_PAYOUT_PAID-${payoutId}`;
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/finance/completed-work", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RECORD_PAYOUT_PAID", payoutId, providerReference }),
      });
      const payload = await response.json();
      if (payload.code === "MFA_STEPUP_REQUIRED") {
        router.push(
          `/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`
        );
        return;
      }
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not record the payout.");
      }
      setNotice("Payout marked paid with the provided transfer reference.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not record the payout.");
    } finally {
      setBusy(null);
    }
  }

  const completedWorkCount = records.filter((record) =>
    ["APPROVED", "DELIVERED", "CLOSED"].includes(record.status)
  ).length;

  const stats = [
    ["Total completed work", completedWorkCount.toString()],
    [
      "Approved compensation",
      moneyByCurrency(
        records,
        (record) => record.claim?.status === "APPROVED",
        (record) =>
          record.claim
            ? { amountCents: record.claim.amount_cents, currency: record.claim.currency }
            : null
      ),
    ],
    [
      "Pending compensation",
      moneyByCurrency(
        records,
        (record) =>
          Boolean(
            record.claim &&
              !["APPROVED", "PAID", "REJECTED"].includes(record.claim.status)
          ),
        (record) =>
          record.claim
            ? { amountCents: record.claim.amount_cents, currency: record.claim.currency }
            : null
      ),
    ],
    [
      "Confirmed worker payouts",
      moneyByCurrency(
        records,
        (record) => record.payout?.status === "PAID",
        (record) =>
          record.payout
            ? { amountCents: record.payout.amount_cents, currency: record.payout.currency }
            : null
      ),
    ],
  ];

  return (
    <div className="space-y-6">
      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200" role="status">{notice}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Finance completion analytics">
        {stats.map(([label, value]) => (
          <article key={label} className="nexora-card rounded-xl p-4">
            <p className="text-xs text-white/55">{label}</p>
            <p className="mt-1 text-xl font-bold text-white">{value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4 lg:grid-cols-[minmax(0,1fr)_190px_190px_190px_auto]">
        <label className="text-xs text-white/60">
          Search worker, customer, order, project, completion
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search IDs or names"
            className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="text-xs text-white/60">
          Work status
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white">
            <option value="ALL">All statuses</option>
            {["SUBMITTED", "UNDER_REVIEW", "REVISION_REQUIRED", "APPROVED", "DELIVERED", "CLOSED", "REJECTED", "SUPERSEDED"].map((item) => (
              <option key={item} value={item}>{item.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-white/60">
          Customer payment
          <select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)} className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white">
            <option value="ALL">All payments</option>
            <option value="VERIFIED">Verified</option>
            <option value="NOT_VERIFIED">Not verified</option>
          </select>
        </label>
        <label className="text-xs text-white/60">
          Payout status
          <select value={payoutStatus} onChange={(event) => setPayoutStatus(event.target.value)} className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white">
            <option value="ALL">All payout states</option>
            <option value="NOT_PREPARED">Not prepared</option>
            {["AWAITING_APPROVAL", "APPROVED", "PROCESSING", "PAID", "FAILED", "CANCELLED"].map((item) => (
              <option key={item} value={item}>{item.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-10 items-center justify-center gap-2 self-end rounded-lg border border-white/10 px-3 text-sm text-white disabled:opacity-50">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refresh
        </button>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-3">
        <p className="text-xs text-white/55">
          Delete archives records so they can be restored; it does not erase financial history.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                `finance-completed-work-${new Date().toISOString().slice(0, 10)}.csv`,
                completedWorkCsvRows
              )
            }
            disabled={loading || completedWorkCsvRows.length <= 1}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-cyan-300/15 px-3 text-xs font-semibold text-cyan-100 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV
          </button>
          <button
            type="button"
            onClick={() =>
              downloadJson(
                `finance-completed-work-${new Date().toISOString().slice(0, 10)}.json`,
                completedWorkJsonRecords
              )
            }
            disabled={loading || completedWorkJsonRecords.length === 0}
            className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-white disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Download JSON
          </button>
          <button
            type="button"
            onClick={() => {
              loadRequestId.current += 1;
              setRecords([]);
              setShowArchived((value) => !value);
            }}
            className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white"
          >
            {showArchived ? "View active records" : "View archived records"}
          </button>
          {!showArchived && (
            <button
              type="button"
              onClick={() => void archive("ARCHIVE_ALL_SUBMISSIONS")}
              disabled={loading || records.length === 0 || busy !== null}
              className="rounded-lg border border-rose-300/30 px-3 py-2 text-xs font-semibold text-rose-100 disabled:opacity-50"
            >
              Delete all active
            </button>
          )}
        </div>
      </section>

      <p className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-100/80">
        Payouts require independent Super Admin approval. Finance can record a bank or payment transfer after it has been completed outside this app; recording a reference does not send money.
      </p>

      {loading && !records.length ? (
        <p className="text-sm text-white/55">Loading completion records…</p>
      ) : visibleRecords.length === 0 ? (
        <p className="nexora-card rounded-xl p-5 text-sm text-white/55">No completion records match these filters.</p>
      ) : (
        visibleRecords.map((record) => (
          <article key={record.id} className="nexora-card space-y-4 rounded-2xl p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  {record.product?.name ?? record.service_name_snapshot} · attempt {record.attempt_number}
                </p>
                <h2 className="mt-1 text-lg font-bold text-white">{record.project_title_snapshot}</h2>
                <p className="mt-1 break-all text-xs text-white/50">
                  Completion {record.id} · Order {record.order_id} · Project {record.project_id}
                </p>
                <p className="mt-1 text-xs text-white/50">
                  Submitted {new Date(record.submitted_at).toLocaleString()}
                </p>
              </div>
              <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-xs font-semibold text-cyan-100">
                Work: {record.status.replace(/_/g, " ")}
              </span>
              <button
                type="button"
                onClick={() =>
                  void archive(
                    showArchived ? "RESTORE_SUBMISSION" : "ARCHIVE_SUBMISSION",
                    record.id
                  )
                }
                disabled={busy !== null}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                  showArchived
                    ? "border-emerald-300/30 text-emerald-100"
                    : "border-rose-300/30 text-rose-100"
                }`}
              >
                {busy === `${showArchived ? "RESTORE_SUBMISSION" : "ARCHIVE_SUBMISSION"}-${record.id}`
                  ? showArchived ? "Restoring…" : "Deleting…"
                  : showArchived ? "Restore" : "Delete"}
              </button>
            </header>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Customer / order</h3>
                <p className="mt-2 text-sm font-semibold text-white">{record.customer?.full_name ?? "Unknown"}</p>
                <p className="text-xs text-white/55">{record.customer?.email ?? "—"}</p>
                <p className="mt-2 text-sm text-white/80">
                  {record.order
                    ? money(record.order.amount_cents, record.order.currency ?? "INR")
                    : "Amount unavailable"}
                </p>
                <p className={`mt-1 text-xs ${record.paymentStatus === "VERIFIED" ? "text-emerald-200" : "text-amber-100"}`}>
                  Customer payment: {record.paymentStatus === "VERIFIED" ? "Verified" : "Not verified"}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Worker</h3>
                <p className="mt-2 text-sm font-semibold text-white">{record.worker?.full_name ?? "Unknown"}</p>
                <p className="text-xs text-white/55">{record.worker?.email ?? "—"}</p>
                <p className="mt-2 break-all text-xs text-white/45">{record.worker_id}</p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Agreed compensation</h3>
                {record.compensation ? (
                  <>
                    <p className="mt-2 text-sm text-white/80">
                      {record.compensation.compensation_model.toLowerCase()} ·{" "}
                      <strong>{money(record.compensation.amount_cents, record.compensation.currency)}</strong>
                    </p>
                    <p className="mt-1 text-xs text-white/50">
                      Super Admin terms {record.compensation.approved_by ? "approved" : "pending"}
                    </p>
                  </>
                ) : <p className="mt-2 text-sm text-amber-100/75">Terms not configured.</p>}
                <p className="mt-2 text-xs text-white/65">
                  Claim: {record.claim?.status.replace(/_/g, " ") ?? "Not eligible"}
                  {record.claim ? ` · ${money(record.claim.amount_cents, record.claim.currency)}` : ""}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Payout state</h3>
                <p className="mt-2 text-sm text-white/80">
                  {record.payout?.status.replace(/_/g, " ") ?? "Not prepared"}
                </p>
                {record.payout && (
                  <>
                    <p className="mt-1 text-xs text-white/55">
                      {money(record.payout.amount_cents, record.payout.currency)}
                    </p>
                    {record.payout.provider_reference && (
                      <p className="mt-1 break-all text-xs text-white/45">
                        Transfer ref: {record.payout.provider_reference}
                      </p>
                    )}
                  </>
                )}
                <p className="mt-2 text-xs text-amber-200/75">
                  Payout record states are not proof of transfer.
                </p>
              </div>
            </div>

            <details className="rounded-xl bg-white/[0.03] p-4">
              <summary className="cursor-pointer text-sm font-semibold text-white">
                Completion notes and supporting documents
              </summary>
              <p className="mt-3 whitespace-pre-wrap text-sm text-white/70">{record.completion_description}</p>
              <p className="mt-2 whitespace-pre-wrap text-xs text-white/55">Tasks: {record.tasks_completed}</p>
              <ul className="mt-3 space-y-2">
                {record.deliverables.map((file) => (
                  <li key={file.id} className="flex items-center justify-between gap-3 rounded-lg bg-black/20 p-3">
                    <span className="text-sm text-white/75">
                      {file.file_name} · v{file.version_number} · {(file.file_size_bytes / (1024 * 1024)).toFixed(1)} MB
                    </span>
                    <a
                      href={`/api/portals/finance/completed-work/${record.id}/deliverables/${file.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE] underline"
                    >
                      <Download className="h-3.5 w-3.5" /> Download
                    </a>
                  </li>
                ))}
                {!record.deliverables.length && <li className="text-sm text-white/50">No linked documents.</li>}
              </ul>
            </details>

            <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
              {record.claim && ["SUBMITTED", "UNDER_REVIEW"].includes(record.claim.status) && (
                <button
                  type="button"
                  disabled={busy === `VERIFY_COMPENSATION-${record.claim.id}`}
                  onClick={() => void act("VERIFY_COMPENSATION", record.claim!.id)}
                  className="rounded-lg bg-cyan-300/15 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50"
                >
                  {busy === `VERIFY_COMPENSATION-${record.claim.id}` ? "Verifying…" : "Verify agreed compensation"}
                </button>
              )}
              {record.claim?.status === "VERIFIED" && !record.payout && (
                <button
                  type="button"
                  disabled={busy === `PREPARE_PAYOUT-${record.claim.id}`}
                  onClick={() => void act("PREPARE_PAYOUT", record.claim!.id)}
                  className="rounded-lg border border-amber-300/30 px-3 py-2 text-xs font-semibold text-amber-100 disabled:opacity-50"
                >
                  {busy === `PREPARE_PAYOUT-${record.claim.id}` ? "Preparing…" : "Prepare payout for approval"}
                </button>
              )}
              {record.payout?.status === "APPROVED" && (
                <div className="flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor={`payout-reference-${record.payout.id}`}>
                    Transfer reference
                  </label>
                  <input
                    id={`payout-reference-${record.payout.id}`}
                    type="text"
                    value={payoutReferences[record.payout.id] ?? ""}
                    onChange={(event) =>
                      setPayoutReferences((current) => ({
                        ...current,
                        [record.payout!.id]: event.target.value,
                      }))
                    }
                    maxLength={200}
                    placeholder="Bank/payment transfer reference"
                    className="min-h-9 rounded-lg border border-white/10 bg-[#070B14] px-3 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={
                      busy === `RECORD_PAYOUT_PAID-${record.payout.id}` ||
                      (payoutReferences[record.payout.id]?.trim().length ?? 0) < 3
                    }
                    onClick={() => void recordPayoutAsPaid(record.payout!.id)}
                    className="rounded-lg border border-emerald-300/30 px-3 py-2 text-xs font-semibold text-emerald-100 disabled:opacity-50"
                  >
                    {busy === `RECORD_PAYOUT_PAID-${record.payout.id}`
                      ? "Recording…"
                      : "Record payout paid"}
                  </button>
                </div>
              )}
            </div>
          </article>
        ))
      )}
    </div>
  );
}
