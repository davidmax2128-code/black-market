"use client";

import { useEffect, useState } from "react";

interface CancellationRequest {
  id: string;
  orderId: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  serviceName: string;
  amountCents: number;
  reason: string;
  requestedAt: string;
}

function formatMoney(amountCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amountCents / 100);
}

export function FinanceOrderCancellationsClient() {
  const [requests, setRequests] = useState<CancellationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/portals/finance/order-cancellations", {
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not load cancellation requests.");
      setRequests(payload.requests ?? []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load cancellation requests.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function review(request: CancellationRequest, decision: "APPROVE" | "REJECT") {
    const note = window.prompt(
      decision === "APPROVE"
        ? "Optional approval note:"
        : "Optional rejection note:",
      ""
    );
    if (note === null) return;

    setBusyId(request.id);
    setError(null);
    try {
      const response = await fetch("/api/portals/finance/order-cancellations/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId: request.id, decision, note }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not review cancellation.");
      setRequests((current) => current.filter((item) => item.id !== request.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not review cancellation.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="space-y-5">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">FINANCE</p>
        <h1 className="mt-1 text-2xl font-bold text-white">Pending order cancellations</h1>
        <p className="mt-1 text-sm text-white/55">Approve or reject customer requests to cancel PENDING orders.</p>
      </header>

      {error && <p className="rounded-xl border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      {loading && <p className="text-sm text-white/55">Loading cancellation requests…</p>}
      {!loading && !requests.length && <p className="nexora-card rounded-xl p-5 text-sm text-white/55">No pending cancellation requests.</p>}

      <div className="space-y-3">
        {requests.map((request) => (
          <article key={request.id} className="nexora-card rounded-2xl p-5">
            <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-center">
              <div>
                <p className="font-semibold text-white">{request.customerName}</p>
                <p className="text-sm text-white/55">{request.customerEmail}</p>
              </div>
              <div>
                <p className="text-sm text-white">{request.serviceName} · {formatMoney(request.amountCents)}</p>
                <p className="mt-1 text-xs text-white/45">Order {request.orderId.slice(0, 8).toUpperCase()}</p>
                {request.reason && <p className="mt-2 text-sm text-white/70">Reason: {request.reason}</p>}
              </div>
              <div className="flex gap-2">
                <button type="button" disabled={busyId === request.id} onClick={() => void review(request, "APPROVE")} className="rounded-lg bg-emerald-300 px-3 py-2 text-sm font-bold text-slate-950 disabled:opacity-50">Approve</button>
                <button type="button" disabled={busyId === request.id} onClick={() => void review(request, "REJECT")} className="rounded-lg border border-rose-300/30 px-3 py-2 text-sm text-rose-100 disabled:opacity-50">Reject</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
