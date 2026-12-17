"use client";

import { useEffect, useRef, useState } from "react";
import { Download, FileText, LoaderCircle, ReceiptText } from "lucide-react";
import {
  date,
  getCustomerInvoiceStatus,
  money,
  shortId,
  text,
} from "../workspace-model";
import type { WorkspaceData } from "../workspace-model";
import { StatusBadge } from "../StatusBadge";
import { EmptyState, Panel } from "../shared";
import { useToast } from "@/components/ui/ToastProvider";

export function Invoices({
  data,
  hasMore,
  loadMore,
  onSearchChange,
}: {
  data: WorkspaceData;
  hasMore: boolean;
  loadMore: (query: string) => Promise<void>;
  onSearchChange: (query: string) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadMessage, setDownloadMessage] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const searchInitialized = useRef(false);
  const { showToast } = useToast();
  const invoices = data.invoices.filter((invoice) =>
    `${invoice.invoice_number ?? ""} ${invoice.service_name ?? ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  const totalCents = data.invoices.reduce(
    (total, invoice) => total + Number(invoice.amount_cents ?? 0),
    0
  );

  useEffect(() => {
    if (!searchInitialized.current) {
      searchInitialized.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      void onSearchChange(query);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [onSearchChange, query]);

  async function downloadInvoice(invoiceId: string, invoiceNumber: string) {
    setDownloadingId(invoiceId);
    setDownloadMessage("");
    try {
      const response = await fetch(
        `/api/portals/customer/invoices/${encodeURIComponent(invoiceId)}`,
        { cache: "no-store" }
      );
      if (!response.ok) throw new Error("Invoice download failed.");

      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `invoice-${invoiceNumber}.pdf`;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      setDownloadMessage(`Invoice ${invoiceNumber} downloaded.`);
      showToast("Invoice downloaded.", "success");
    } catch {
      setDownloadMessage(`Could not download invoice ${invoiceNumber}. Try again.`);
      showToast("Invoice download failed. Please try again.", "error");
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <Panel title="Purchase history" className="customer-invoices">
      <div className="customer-invoice-summary">
        <span>
          {data.pagination?.invoices?.total ?? data.invoices.length} invoice
          {(data.pagination?.invoices?.total ?? data.invoices.length) === 1 ? "" : "s"}
        </span>
        <strong>Billed in loaded history · {money(totalCents)}</strong>
      </div>
      <label className="customer-field customer-invoice-search">
        <span>Search invoices</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Invoice number or service"
        />
      </label>
      <p className="sr-only" role="status" aria-live="polite">
        {downloadMessage}
      </p>
      <div className="customer-invoice-table">
        <div className="customer-invoice-header">
          <span>Invoice</span>
          <span>Date</span>
          <span>Service</span>
          <span>Course</span>
          <span>Amount</span>
          <span>Receipt</span>
        </div>
        {invoices.map((invoice) => (
          <div key={String(invoice.id)} className="customer-invoice-row">
            <span data-label="Invoice">
              <FileText />
              <strong>{text(invoice.invoice_number)}</strong>
            </span>
            <span data-label="Date">{date(invoice.issued_at)}</span>
            <span data-label="Service">{text(invoice.service_name)}</span>
            <span data-label="Course">
              <strong>{text(invoice.course_code, "N/A")}</strong>
              <small>{text(invoice.course_name, "N/A")}</small>
            </span>
            <span data-label="Amount">
              <strong>{money(Number(invoice.amount_cents))}</strong>
              <StatusBadge status={getCustomerInvoiceStatus(invoice)} />
              {getCustomerInvoiceStatus(invoice) === "REFUNDED" && (
                <small>
                  Refunded{" "}
                  {money(Number(invoice.refund_amount_cents ?? invoice.amount_cents))}
                  {" · "}
                  {invoice.refunded_at
                    ? date(invoice.refunded_at)
                    : "Refund date unavailable"}
                </small>
              )}
            </span>
            <button
              type="button"
              data-label="Receipt"
              onClick={() =>
                void downloadInvoice(
                  String(invoice.id),
                  text(invoice.invoice_number, shortId(invoice.id))
                )
              }
              disabled={downloadingId !== null}
              aria-busy={downloadingId === String(invoice.id)}
              aria-label={`Download invoice ${text(invoice.invoice_number, shortId(invoice.id))} as PDF`}
            >
              {downloadingId === String(invoice.id) ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <Download aria-hidden="true" />
              )}
              {downloadingId === String(invoice.id) ? "Preparing" : "PDF"}
            </button>
          </div>
        ))}
        {!invoices.length && (
          <EmptyState
            icon={ReceiptText}
            title={data.invoices.length ? "No matching invoices" : "No invoices yet"}
            copy={data.invoices.length ? "Try a different search term." : "Paid orders will generate downloadable invoices."}
          />
        )}
      </div>
      {hasMore && (
        <button
          type="button"
          className="customer-secondary-button"
          disabled={loadingMore}
          onClick={async () => {
            setLoadingMore(true);
            try {
              await loadMore(query);
            } finally {
              setLoadingMore(false);
            }
          }}
        >
          {loadingMore ? "Loading…" : "Load older invoices"}
        </button>
      )}
    </Panel>
  );
}
