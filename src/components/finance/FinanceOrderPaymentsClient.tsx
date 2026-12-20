"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock3, ExternalLink, Loader2, RefreshCw, XCircle } from "lucide-react";

interface PaymentSubmission {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  serviceName: string;
  orderStatus: string;
  receiptNumber: string;
  amountCents: number;
  utrReference: string;
  evidenceUrl: string | null;
  submittedAt: string;
}

function formatMoney(amountCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function FinanceOrderPaymentsClient() {
  const [submissions, setSubmissions] = useState<PaymentSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSubmissions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/portals/finance/order-payments", { cache: "no-store" });
      const payload = (await response.json()) as {
        submissions?: PaymentSubmission[];
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error ?? "Could not load pending payments.");
      setSubmissions(payload.submissions ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load pending payments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSubmissions();
  }, [loadSubmissions]);

  async function reviewSubmission(submission: PaymentSubmission, decision: "APPROVE" | "REJECT") {
    const verb = decision === "APPROVE" ? "verify" : "reject";
    if (!window.confirm(`${verb === "verify" ? "Verify" : "Reject"} payment ${submission.receiptNumber} for ${formatMoney(submission.amountCents)}?`)) {
      return;
    }
    const note =
      decision === "REJECT"
        ? window.prompt("Optional note for the customer:", "") ?? null
        : "";
    if (note === null) return;

    setReviewingId(submission.id);
    setError(null);
    try {
      const response = await fetch("/api/portals/finance/order-payments/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: submission.id, decision, note }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not review this payment.");
      setSubmissions((current) => current.filter((item) => item.id !== submission.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review this payment.");
    } finally {
      setReviewingId(null);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">FINANCE</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Direct payment verification</h1>
          <p className="mt-1 max-w-2xl text-sm text-white/55">
            Check each UPI reference and optional screenshot against the incoming payment before approving.
            Only an approved payment marks its order paid.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadSubmissions()}
          disabled={loading}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/10 px-4 text-sm text-white hover:bg-white/[0.05] disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-100">{error}</p>}
      {loading && (
        <p role="status" className="flex items-center gap-2 rounded-xl border border-white/10 p-5 text-sm text-white/60">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading payment submissions…
        </p>
      )}
      {!loading && !error && !submissions.length && (
        <p className="rounded-2xl border border-white/10 bg-[#0B1120] p-6 text-sm text-white/55">
          No direct payments are waiting for verification.
        </p>
      )}

      <div className="space-y-4">
        {submissions.map((submission) => (
          <article key={submission.id} className="rounded-2xl border border-white/10 bg-[#0B1120] p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-200">
                  <Clock3 className="mr-1 inline h-3.5 w-3.5" /> Awaiting verification
                </p>
                <h2 className="mt-2 text-lg font-semibold text-white">{submission.customerName}</h2>
                <p className="text-sm text-white/55">{submission.customerEmail}</p>
              </div>
              <strong className="text-xl text-white">{formatMoney(submission.amountCents)}</strong>
            </div>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div><dt className="text-xs text-white/40">Order</dt><dd className="mt-1 font-mono text-cyan-100">{submission.orderId.slice(0, 8).toUpperCase()}</dd></div>
              <div><dt className="text-xs text-white/40">Service</dt><dd className="mt-1 text-white/80">{submission.serviceName}</dd></div>
              <div><dt className="text-xs text-white/40">Receipt</dt><dd className="mt-1 font-mono text-white/80">{submission.receiptNumber}</dd></div>
              <div><dt className="text-xs text-white/40">UPI reference</dt><dd className="mt-1 break-all font-mono text-white/90">{submission.utrReference}</dd></div>
              <div><dt className="text-xs text-white/40">Submitted</dt><dd className="mt-1 text-white/80">{new Date(submission.submittedAt).toLocaleString()}</dd></div>
              <div>
                <dt className="text-xs text-white/40">Evidence</dt>
                <dd className="mt-1">
                  {submission.evidenceUrl ? (
                    <a href={submission.evidenceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-cyan-200 underline">
                      View private screenshot <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ) : <span className="text-white/55">No screenshot supplied</span>}
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex flex-wrap gap-3 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => void reviewSubmission(submission, "APPROVE")}
                disabled={reviewingId !== null}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 disabled:opacity-50"
              >
                {reviewingId === submission.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                Verify payment
              </button>
              <button
                type="button"
                onClick={() => void reviewSubmission(submission, "REJECT")}
                disabled={reviewingId !== null}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-rose-300/30 px-4 text-sm font-semibold text-rose-100 disabled:opacity-50"
              >
                <XCircle className="h-4 w-4" /> Reject
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
