"use client";

import { Printer, ShieldCheck } from "lucide-react";

export interface ManualPaymentReceipt {
  id: string;
  receiptNumber: string;
  orderId: string;
  amountCents: number;
  utrReference: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  submittedAt: string;
  reviewNote?: string;
}

function formatMoney(amountCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function PaymentReceipt({
  receipt,
  serviceName,
}: {
  receipt: ManualPaymentReceipt;
  serviceName: string;
}) {
  const statusLabel = {
    PENDING: "Awaiting Finance verification",
    APPROVED: "Payment verified by Finance",
    REJECTED: "Payment could not be verified",
  }[receipt.status];

  return (
    <section className="customer-payment-receipt" aria-labelledby={`receipt-${receipt.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-200">
            Payment submission receipt
          </p>
          <h3 id={`receipt-${receipt.id}`} className="mt-1 text-lg font-semibold text-white">
            {statusLabel}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-3 text-sm text-white hover:bg-white/[0.05]"
        >
          <Printer className="h-4 w-4" /> Print / save
        </button>
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-white/45">Receipt number</dt><dd className="mt-1 font-mono text-white">{receipt.receiptNumber}</dd></div>
        <div><dt className="text-xs text-white/45">Order</dt><dd className="mt-1 font-mono text-white">{receipt.orderId.slice(0, 8).toUpperCase()}</dd></div>
        <div><dt className="text-xs text-white/45">Service</dt><dd className="mt-1 text-white">{serviceName}</dd></div>
        <div><dt className="text-xs text-white/45">Amount submitted</dt><dd className="mt-1 font-semibold text-white">{formatMoney(receipt.amountCents)}</dd></div>
        <div><dt className="text-xs text-white/45">UPI reference</dt><dd className="mt-1 break-all font-mono text-white">{receipt.utrReference}</dd></div>
        <div><dt className="text-xs text-white/45">Submitted on</dt><dd className="mt-1 text-white">{new Date(receipt.submittedAt).toLocaleString()}</dd></div>
      </dl>
      <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200/20 bg-amber-200/[0.06] p-3 text-sm text-amber-100">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
        {receipt.status === "PENDING"
          ? "This acknowledges your payment details only; payment is not confirmed until Finance verifies it."
          : receipt.status === "REJECTED"
            ? `${receipt.reviewNote || "Finance could not match this payment."} Check the UTR/reference and submitted amount, then contact support or submit again only if the transaction was actually completed.`
            : "Your payment has been verified by Finance."}
      </p>
      <p className="mt-3 text-sm font-semibold text-white">Save this until your product arrives.</p>
    </section>
  );
}
