"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, ExternalLink, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";

interface CompletionRecord {
  id: string;
  project_id: string;
  order_id: string;
  customer_id: string;
  worker_id: string;
  product_id: string;
  project_title_snapshot: string;
  service_name_snapshot: string;
  completion_date: string;
  completion_description: string;
  tasks_completed: string;
  final_notes: string;
  status: string;
  attempt_number: number;
  submitted_at: string;
  reviewed_at: string | null;
  review_reason: string;
  delivered_at: string | null;
  closed_at: string | null;
  project: { id: string; title: string; status: string } | null;
  order: { id: string; amount_cents: number; currency: string; status: string } | null;
  product: { id: string; name: string; slug: string } | null;
  customer: { id: string; full_name: string; email: string } | null;
  worker: { id: string; full_name: string; email: string } | null;
  compensation: {
    id: string;
    compensation_model: string;
    amount_cents: number;
    currency: string;
    terms: Record<string, unknown>;
    approved_by: string | null;
    configured_by: string;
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
    paid_at: string | null;
  } | null;
  paymentStatus: "VERIFIED" | "NOT_VERIFIED";
  deliverables: Array<{
    id: string;
    file_name: string;
    content_type: string;
    file_size_bytes: number;
    review_status: string;
    version_number: number;
    submitted_at: string;
  }>;
  reviews: Array<{
    id: string;
    decision: string;
    reason: string;
    created_at: string;
  }>;
  history: Array<{
    id: string;
    event_type: string;
    from_status: string | null;
    to_status: string | null;
    created_at: string;
  }>;
}

function money(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function AdminCompletedWorkClient() {
  const [records, setRecords] = useState<CompletionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("ALL");
  const [submissionDate, setSubmissionDate] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    fileName: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/completed-work");
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not load completion records.");
      }
      setRecords(payload.submissions ?? []);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load completion records."
      );
    } finally {
      setLoading(false);
    }
  }, []);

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
      const matchesSearch = !query || searchable.includes(query);
      const matchesStatus = status === "ALL" || record.status === status;
      const matchesDate =
        !submissionDate ||
        record.submitted_at.slice(0, 10) === submissionDate;
      return matchesSearch && matchesStatus && matchesDate;
    });
  }, [records, search, status, submissionDate]);

  async function act(
    key: string,
    body: Record<string, unknown>,
    successMessage: string
  ) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/completed-work", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "The completion action failed.");
      }
      setNotice(successMessage);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The completion action failed."
      );
    } finally {
      setBusy(null);
    }
  }

  async function deleteDeliverable() {
    if (!deleteTarget) return;
    setBusy(`delete-${deleteTarget.id}`);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(
        `/api/admin/projects/deliverables/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Could not delete the deliverable.");
      }
      setDeleteTarget(null);
      setNotice(`${deleteTarget.fileName} was deleted.`);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not delete the deliverable."
      );
    } finally {
      setBusy(null);
    }
  }

  const counts = {
    total: records.length,
    awaiting: records.filter((record) =>
      ["SUBMITTED", "UNDER_REVIEW"].includes(record.status)
    ).length,
    approved: records.filter((record) => record.status === "APPROVED").length,
    revisions: records.filter((record) => record.status === "REVISION_REQUIRED").length,
    delivered: records.filter((record) =>
      ["DELIVERED", "CLOSED"].includes(record.status)
    ).length,
  };

  return (
    <div className="space-y-6">
      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete deliverable file?"
      >
        <p className="text-sm leading-6 text-white/70">
          This permanently removes{" "}
          <strong className="text-white">{deleteTarget?.fileName}</strong>{" "}
          from storage and immediately hides it from the customer.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            className="rounded-lg border border-white/10 px-4 py-2 text-sm text-white/75"
            onClick={() => setDeleteTarget(null)}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={Boolean(deleteTarget && busy === `delete-${deleteTarget.id}`)}
            className="rounded-lg border border-rose-400/25 bg-rose-400/15 px-4 py-2 text-sm font-semibold text-rose-100 disabled:opacity-50"
            onClick={() => void deleteDeliverable()}
          >
            Delete permanently
          </button>
        </div>
      </Dialog>
      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200" role="status">{notice}</p>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Completion analytics">
        {[
          ["Total submissions", counts.total],
          ["Awaiting review", counts.awaiting],
          ["Approved", counts.approved],
          ["Revisions required", counts.revisions],
          ["Delivered", counts.delivered],
        ].map(([label, count]) => (
          <article key={label} className="nexora-card rounded-xl p-4">
            <p className="text-xs text-white/55">{label}</p>
            <p className="mt-1 text-2xl font-bold text-white">{count}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-3 rounded-2xl border border-white/10 bg-white/[0.025] p-4 sm:grid-cols-[minmax(0,1fr)_200px_190px_auto]">
        <label className="text-xs text-white/60">
          Search submission, order, project, product, customer, worker
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search IDs or names"
            className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
          />
        </label>
        <label className="text-xs text-white/60">
          Completion status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
          >
            <option value="ALL">All statuses</option>
            {["SUBMITTED", "UNDER_REVIEW", "REVISION_REQUIRED", "APPROVED", "DELIVERED", "CLOSED", "REJECTED", "SUPERSEDED"].map((item) => (
              <option key={item} value={item}>{item.replace(/_/g, " ")}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-white/60">
          Submission date
          <input
            type="date"
            value={submissionDate}
            onChange={(event) => setSubmissionDate(event.target.value)}
            className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
          />
        </label>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-end rounded-lg border border-white/10 px-3 text-sm text-white disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refresh
        </button>
      </section>

      <p className="text-xs text-white/45">
        Showing {visibleRecords.length} of {records.length} records. Customer payment and worker compensation are kept separate.
      </p>
      {loading && !records.length ? (
        <p className="text-sm text-white/55">Loading completion records…</p>
      ) : visibleRecords.length === 0 ? (
        <p className="nexora-card rounded-xl p-5 text-sm text-white/55">
          No completion submissions match these filters.
        </p>
      ) : (
        visibleRecords.map((record) => (
          <article key={record.id} className="nexora-card space-y-4 rounded-2xl p-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  {record.product?.name ?? record.service_name_snapshot} · attempt {record.attempt_number}
                </p>
                <h2 className="mt-1 text-lg font-bold text-white">
                  {record.project_title_snapshot}
                </h2>
                <p className="mt-1 break-all text-xs text-white/50">
                  Completion {record.id} · Order {record.order_id} · Project {record.project_id}
                </p>
                <p className="mt-1 text-xs text-white/50">
                  Submitted {new Date(record.submitted_at).toLocaleString()} · completion date{" "}
                  {new Date(`${record.completion_date}T00:00:00`).toLocaleDateString()}
                </p>
              </div>
              <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-xs font-semibold text-cyan-100">
                {record.status.replace(/_/g, " ")}
              </span>
            </header>

            <div className="grid gap-3 lg:grid-cols-3">
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Customer</h3>
                <p className="mt-2 text-sm font-semibold text-white">{record.customer?.full_name ?? "Unknown"}</p>
                <p className="text-xs text-white/55">{record.customer?.email ?? "—"}</p>
                <p className="mt-2 text-xs text-white/45">{record.customer_id}</p>
                <p className="mt-2 text-xs text-white/65">
                  Order payment: {record.paymentStatus === "VERIFIED" ? "Verified" : "Not verified"} ·{" "}
                  {record.order
                    ? money(record.order.amount_cents, record.order.currency ?? "INR")
                    : "Amount unavailable"}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Worker</h3>
                <p className="mt-2 text-sm font-semibold text-white">{record.worker?.full_name ?? "Unknown"}</p>
                <p className="text-xs text-white/55">{record.worker?.email ?? "—"}</p>
                <p className="mt-2 break-all text-xs text-white/45">{record.worker_id}</p>
                <p className="mt-2 text-xs text-white/65">
                  Project status: {record.project?.status?.replace(/_/g, " ") ?? "—"}
                </p>
              </div>
              <div className="rounded-xl bg-white/[0.03] p-4">
                <h3 className="text-xs font-semibold uppercase text-white/50">Compensation and payout</h3>
                {record.compensation ? (
                  <>
                    <p className="mt-2 text-sm text-white/80">
                      Agreed {record.compensation.compensation_model.toLowerCase()}:{" "}
                      <strong>{money(record.compensation.amount_cents, record.compensation.currency)}</strong>
                    </p>
                    <p className="mt-1 text-xs text-white/50">
                      Terms {record.compensation.approved_by ? "approved" : "awaiting Super Admin approval"}
                    </p>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-amber-100/75">Compensation terms not configured.</p>
                )}
                <p className="mt-2 text-xs text-white/65">
                  Claim: {record.claim?.status.replace(/_/g, " ") ?? "Not eligible"} ·{" "}
                  {record.claim
                    ? money(record.claim.amount_cents, record.claim.currency)
                    : "—"}
                </p>
                <p className="mt-1 text-xs text-white/65">
                  Payout: {record.payout?.status.replace(/_/g, " ") ?? "Not prepared"}
                </p>
                <p className="mt-2 text-xs text-amber-200/75">
                  Payout execution is disabled; statuses do not represent a bank transfer.
                </p>
              </div>
            </div>

            <details className="rounded-xl bg-white/[0.03] p-4">
              <summary className="cursor-pointer text-sm font-semibold text-white">
                Review submission, tasks, files, and history
              </summary>
              <div className="mt-4 space-y-4">
                <div>
                  <h3 className="text-xs font-semibold uppercase text-white/50">Work completed</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-white/75">{record.completion_description}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-white/60">Tasks: {record.tasks_completed}</p>
                  {record.final_notes && (
                    <p className="mt-2 whitespace-pre-wrap text-sm text-amber-100/70">Internal notes: {record.final_notes}</p>
                  )}
                  {typeof record.compensation?.terms?.description === "string" &&
                    record.compensation.terms.description && (
                    <p className="mt-2 text-xs text-white/55">
                      Compensation terms: {String(record.compensation.terms.description)}
                    </p>
                  )}
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase text-white/50">Submitted deliverables</h3>
                  <ul className="mt-2 space-y-2">
                    {record.deliverables.map((file) => (
                      <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-black/20 p-3">
                        <span className="text-sm text-white/80">
                          {file.file_name} · v{file.version_number} ·{" "}
                          {(file.file_size_bytes / (1024 * 1024)).toFixed(1)} MB · {file.review_status.replace(/_/g, " ")}
                        </span>
                        <a
                          href={`/api/admin/projects/deliverables/${file.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#22D3EE] underline"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download / inspect
                        </a>
                        {file.review_status === "APPROVED" && (
                          <button
                            type="button"
                            disabled={busy === `delete-${file.id}`}
                            onClick={() =>
                              setDeleteTarget({
                                id: file.id,
                                fileName: file.file_name,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/20 bg-rose-400/[0.08] px-2.5 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-400/[0.14] disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete file
                          </button>
                        )}
                      </li>
                    ))}
                    {!record.deliverables.length && (
                      <li className="text-sm text-white/50">No files linked to this submission.</li>
                    )}
                  </ul>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <h3 className="text-xs font-semibold uppercase text-white/50">Review history</h3>
                    <ul className="mt-2 space-y-2 text-xs text-white/65">
                      {record.reviews.map((review) => (
                        <li key={review.id}>
                          {review.decision.replace(/_/g, " ")} · {new Date(review.created_at).toLocaleString()}
                          {review.reason ? ` · ${review.reason}` : ""}
                        </li>
                      ))}
                      {!record.reviews.length && <li>No review actions yet.</li>}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold uppercase text-white/50">Completion history</h3>
                    <ul className="mt-2 space-y-2 text-xs text-white/65">
                      {record.history.map((entry) => (
                        <li key={entry.id}>
                          {entry.event_type.replace(/_/g, " ")} · {entry.from_status ?? "—"} → {entry.to_status ?? "—"} · {new Date(entry.created_at).toLocaleString()}
                        </li>
                      ))}
                      {!record.history.length && <li>No completion history yet.</li>}
                    </ul>
                  </div>
                </div>
                <a
                  href={`/admin/projects#admin-project-${record.project_id}`}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-[#22D3EE] underline"
                >
                  View original project and requirements <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </details>

            <div className="flex flex-wrap items-end gap-2 border-t border-white/10 pt-4">
              {record.compensation && !record.compensation.approved_by && (
                <button
                  type="button"
                  disabled={busy === `comp-${record.project_id}`}
                  onClick={() =>
                    void act(
                      `comp-${record.project_id}`,
                      { action: "APPROVE_COMPENSATION", projectId: record.project_id },
                      "Agreed compensation terms approved."
                    )
                  }
                  className="rounded-lg border border-violet-300/30 px-3 py-2 text-xs font-semibold text-violet-100 disabled:opacity-50"
                >
                  {busy === `comp-${record.project_id}` ? "Approving…" : "Approve compensation terms"}
                </button>
              )}
              {record.payout?.status === "AWAITING_APPROVAL" && (
                <button
                  type="button"
                  disabled={busy === `payout-${record.payout!.id}`}
                  onClick={() =>
                    void act(
                      `payout-${record.payout!.id}`,
                      {
                        action: "APPROVE_PAYOUT",
                        payoutId: record.payout!.id,
                        reason: reasons[record.payout!.id] ?? "",
                      },
                      "Payout record approved. No transfer was initiated."
                    )
                  }
                  className="rounded-lg border border-amber-300/30 px-3 py-2 text-xs font-semibold text-amber-100 disabled:opacity-50"
                >
                  {busy === `payout-${record.payout!.id}` ? "Approving…" : "Approve payout record"}
                </button>
              )}
              {["SUBMITTED", "UNDER_REVIEW"].includes(record.status) && (
                <>
                  {record.status === "SUBMITTED" && (
                    <button
                      type="button"
                      disabled={busy === record.id}
                      onClick={() =>
                        void act(
                          record.id,
                          { action: "REVIEW", submissionId: record.id, decision: "UNDER_REVIEW" },
                          "Submission moved to Admin review."
                        )
                      }
                      className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white disabled:opacity-50"
                    >
                      Start review
                    </button>
                  )}
                  <input
                    value={reasons[record.id] ?? ""}
                    onChange={(event) =>
                      setReasons((current) => ({ ...current, [record.id]: event.target.value }))
                    }
                    maxLength={2000}
                    placeholder="Reason required for revision or rejection"
                    className="min-w-[220px] flex-1 rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-xs text-white"
                  />
                  {(["APPROVED", "REVISION_REQUIRED", "REJECTED"] as const).map((decision) => (
                    <button
                      key={decision}
                      type="button"
                      disabled={busy === `${record.id}-${decision}`}
                      onClick={() =>
                        void act(
                          `${record.id}-${decision}`,
                          {
                            action: "REVIEW",
                            submissionId: record.id,
                            decision,
                            reason: reasons[record.id] ?? "",
                          },
                          `Submission ${decision.toLowerCase().replace(/_/g, " ")}.`
                        )
                      }
                      className={`rounded-lg px-3 py-2 text-xs font-semibold disabled:opacity-50 ${
                        decision === "APPROVED"
                          ? "bg-emerald-400/15 text-emerald-200"
                          : decision === "REJECTED"
                            ? "bg-rose-400/10 text-rose-200"
                            : "bg-amber-400/10 text-amber-100"
                      }`}
                    >
                      {busy === `${record.id}-${decision}` ? <Loader2 className="h-4 w-4 animate-spin" /> : decision.replace(/_/g, " ")}
                    </button>
                  ))}
                </>
              )}
              {record.status === "APPROVED" && (
                <button
                  type="button"
                  disabled={busy === `${record.id}-DELIVERED`}
                  onClick={() =>
                    void act(
                      `${record.id}-DELIVERED`,
                      { action: "REVIEW", submissionId: record.id, decision: "DELIVERED" },
                      "Project marked delivered to the customer."
                    )
                  }
                  className="rounded-lg bg-emerald-400/15 px-3 py-2 text-xs font-semibold text-emerald-100 disabled:opacity-50"
                >
                  Mark customer delivery completed
                </button>
              )}
              {record.status === "DELIVERED" && (
                <button
                  type="button"
                  disabled={busy === `${record.id}-CLOSED`}
                  onClick={() =>
                    void act(
                      `${record.id}-CLOSED`,
                      { action: "REVIEW", submissionId: record.id, decision: "CLOSED" },
                      "Completion record closed."
                    )
                  }
                  className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white disabled:opacity-50"
                >
                  Close completion
                </button>
              )}
            </div>
          </article>
        ))
      )}
    </div>
  );
}
