"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, LoaderCircle, RefreshCw, Search, ShieldCheck, Trash2, Users } from "lucide-react";
import { downloadCsv } from "@/lib/csv";

interface FinanceWorker {
  id: string;
  full_name: string;
  email: string;
  account_status: string;
  employee: {
    employee_code: string;
    department: string;
    job_title: string;
    employment_status: string;
    hired_at: string;
  } | null;
  verifiedPhone: string | null;
  phoneStatus: string;
  summary: {
    pendingClaimCount: number;
    pendingClaimAmountCents: number;
    approvedCompensationCents: number;
    paidPayoutsCents: number;
    outstandingCents: number;
  };
  claims: Array<{
    id: string;
    project_id: string;
    amount_cents: number;
    currency: string;
    status: string;
    submitted_at: string;
    paid_at: string | null;
  }>;
  payouts: Array<{
    id: string;
    amount_cents: number;
    currency: string;
    status: string;
    paid_at: string | null;
    created_at: string;
  }>;
}

function inr(amountCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amountCents / 100);
}

export function FinanceWorkersClient() {
  const [workers, setWorkers] = useState<FinanceWorker[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetch("/api/portals/finance/workers", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load worker finance records.");
        if (!Array.isArray(payload.workers)) throw new Error("The worker finance response was invalid.");
        if (active) setWorkers(payload.workers);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load worker finance records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return workers;
    return workers.filter((worker) =>
      [worker.full_name, worker.email, worker.employee?.employee_code, worker.employee?.department, worker.verifiedPhone]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [search, workers]);

  const totals = workers.reduce(
    (result, worker) => ({
      outstandingCents: result.outstandingCents + worker.summary.outstandingCents,
      pendingClaims: result.pendingClaims + worker.summary.pendingClaimCount,
      verifiedPhones: result.verifiedPhones + Number(Boolean(worker.verifiedPhone)),
    }),
    { outstandingCents: 0, pendingClaims: 0, verifiedPhones: 0 }
  );

  async function removeWorkers(targetUserIds: string[]) {
    if (!targetUserIds.length) return;
    const deletingAll = targetUserIds.length === workers.length;
    if (!window.confirm(deletingAll
      ? `Delete all ${targetUserIds.length} workers from the active directory? This cannot be undone.`
      : "Delete this worker from the active directory? This cannot be undone."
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
            ? { role: "WORKER", targetUserIds }
            : { role: "WORKER", targetUserId: targetUserIds[0] }
        ),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not remove worker.");
      }
      setWorkers((current) => deletingAll ? [] : current.filter((worker) => worker.id !== targetUserIds[0]));
      setNotice("Worker directory record(s) removed.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove worker.");
    } finally {
      setBusyId(null);
    }
  }

  async function exportWorkers() {
    if (!workers.length) return;
    if (!window.confirm("Download all Finance worker records and schedule them for deletion in 72 hours?")) return;

    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      downloadCsv(
        `finance-worker-directory-${new Date().toISOString().slice(0, 10)}.csv`,
        [
          ["Worker ID", "Name", "Email", "Employee code", "Department", "Job title", "Phone", "Phone status"],
          ...workers.map((worker) => [
            worker.id,
            worker.full_name,
            worker.email,
            worker.employee?.employee_code,
            worker.employee?.department,
            worker.employee?.job_title,
            worker.verifiedPhone,
            worker.phoneStatus,
          ]),
        ]
      );
      const response = await fetch("/api/portals/finance/exports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: "WORKER", userIds: workers.map((worker) => worker.id) }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not schedule worker purge.");
      }
      setNotice("CSV downloaded. Worker records are scheduled for deletion in 72 hours.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export worker records.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-3">
        <article className="nexora-card rounded-2xl p-5"><p className="text-xs text-white/50">Workers</p><p className="mt-1 text-2xl font-bold text-white">{workers.length}</p></article>
        <article className="nexora-card rounded-2xl p-5"><p className="text-xs text-white/50">Verified contacts</p><p className="mt-1 text-2xl font-bold text-emerald-200">{totals.verifiedPhones}</p></article>
        <article className="nexora-card rounded-2xl p-5"><p className="text-xs text-white/50">Outstanding verified claims</p><p className="mt-1 text-2xl font-bold text-amber-100">{inr(totals.outstandingCents)}</p></article>
      </section>

      <section className="nexora-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">FINANCE · READ ONLY</p>
            <h2 className="mt-1 text-xl font-bold text-white">Worker compensation directory</h2>
            <p className="mt-1 max-w-3xl text-sm text-white/50">View verified contact numbers and existing compensation records. This directory cannot change worker identity, contact, claims, or payout state.</p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:max-w-xl sm:justify-end">
            <button type="button" disabled={exporting || !workers.length} onClick={() => void exportWorkers()} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white/75 disabled:opacity-50">
              <Download className="h-4 w-4" /> {exporting ? "Preparing…" : "Download CSV"}
            </button>
            <button type="button" disabled={busyId === "__all__" || !workers.length} onClick={() => void removeWorkers(workers.map((worker) => worker.id))} className="inline-flex items-center gap-2 rounded-xl border border-rose-300/25 px-3 py-2 text-sm text-rose-100 disabled:opacity-50">
              <Trash2 className="h-4 w-4" /> {busyId === "__all__" ? "Deleting…" : "Delete all"}
            </button>
            <label className="relative block min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
              <input className="w-full rounded-xl border border-white/10 bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-300/50" placeholder="Search workers" value={search} onChange={(event) => setSearch(event.target.value)} />
            </label>
            <button
              type="button"
              onClick={() => setReloadKey((key) => key + 1)}
              disabled={loading}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 px-3 py-2 text-sm text-white/75 hover:border-cyan-300/40 hover:text-white disabled:cursor-wait disabled:opacity-50"
              aria-label="Refresh worker finance records"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              <span className="sr-only sm:not-sr-only">Refresh</span>
            </button>
          </div>
        </div>

        {error && <p className="mt-4 rounded-lg border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
        {notice && <p className="mt-4 rounded-lg border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}

        <div className="mt-5 space-y-3">
          {loading && workers.length === 0 && (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-white/10 p-8 text-sm text-white/55" role="status">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Loading worker finance records…
            </div>
          )}
          {filtered.map((worker) => (
            <details key={worker.id} className="group rounded-2xl border border-white/10 bg-[#070B14]/70 p-4 sm:p-5">
              <summary className="flex cursor-pointer list-none flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-200"><Users className="h-5 w-5" /></span>
                  <div className="min-w-0">
                    <h3 className="font-bold text-white">{worker.full_name || "Unnamed worker"}</h3>
                    <p className="break-all text-sm text-white/55">{worker.email} · {worker.employee?.employee_code ?? "No employee code"}</p>
                    <p className="mt-1 text-xs text-white/40">{worker.employee?.job_title || "Role not set"} · {worker.employee?.department || "Department not set"} · {worker.employee?.employment_status ?? worker.account_status}</p>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3 xl:min-w-[520px]">
                  <div><p className="text-[11px] text-white/40">Verified phone</p><p className="mt-1 text-sm text-white">{worker.verifiedPhone ? <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-emerald-300" />{worker.verifiedPhone}</span> : <span className="text-white/45">Not verified</span>}</p></div>
                  <div><p className="text-[11px] text-white/40">Pending claims</p><p className="mt-1 text-sm text-amber-100">{worker.summary.pendingClaimCount} · {inr(worker.summary.pendingClaimAmountCents)}</p></div>
                  <div><p className="text-[11px] text-white/40">Outstanding</p><p className="mt-1 text-sm font-semibold text-white">{inr(worker.summary.outstandingCents)}</p></div>
                </div>
                <button type="button" disabled={busyId === worker.id} onClick={(event) => { event.preventDefault(); void removeWorkers([worker.id]); }} className="inline-flex items-center gap-1 rounded-lg border border-rose-300/25 px-2.5 py-1.5 text-xs text-rose-100 disabled:opacity-50">
                  <Trash2 className="h-3.5 w-3.5" /> {busyId === worker.id ? "Deleting…" : "Delete"}
                </button>
              </summary>
              <div className="mt-5 grid gap-5 border-t border-white/10 pt-5 lg:grid-cols-2">
                <section>
                  <h4 className="text-sm font-semibold text-white">Compensation claims</h4>
                  <p className="mt-1 text-xs text-white/45">Approved compensation: {inr(worker.summary.approvedCompensationCents)}</p>
                  <ul className="mt-3 space-y-2">
                    {worker.claims.map((claim) => (
                      <li key={claim.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white/[0.03] p-3 text-xs">
                        <span className="text-white/65">{claim.status.replace(/_/g, " ")} · {new Date(claim.submitted_at).toLocaleDateString()}</span>
                        <strong className="text-white">{inr(claim.amount_cents)}</strong>
                      </li>
                    ))}
                    {!worker.claims.length && <li className="text-xs text-white/40">No compensation claims.</li>}
                  </ul>
                </section>
                <section>
                  <h4 className="text-sm font-semibold text-white">Payout history</h4>
                  <p className="mt-1 text-xs text-white/45">Completed payouts: {inr(worker.summary.paidPayoutsCents)}</p>
                  <ul className="mt-3 space-y-2">
                    {worker.payouts.map((payout) => (
                      <li key={payout.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white/[0.03] p-3 text-xs">
                        <span className="text-white/65">{payout.status.replace(/_/g, " ")} · {new Date(payout.paid_at ?? payout.created_at).toLocaleDateString()}</span>
                        <strong className="text-white">{inr(payout.amount_cents)}</strong>
                      </li>
                    ))}
                    {!worker.payouts.length && <li className="text-xs text-white/40">No payout records.</li>}
                  </ul>
                  <p className="mt-3 text-[11px] text-white/35">A payout record is not proof of a bank transfer. Actual payout execution remains a separate approved process.</p>
                </section>
              </div>
            </details>
          ))}
          {!loading && !error && !filtered.length && (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-white/45">
              No workers match this search.
            </div>
          )}
        </div>
        <p className="mt-5 text-xs text-white/40">{totals.pendingClaims} claims are awaiting Finance review. Unverified phone submissions and phone-change history are not available in this portal.</p>
      </section>
    </div>
  );
}
