"use client";

import { useState } from "react";
import { Download, FileText, ReceiptText } from "lucide-react";
import { date, money, shortId, text } from "../workspace-model";
import type { WorkspaceData } from "../workspace-model";
import { EmptyState, Panel } from "../shared";

export function Invoices({ data }: { data: WorkspaceData }) {
  const [query, setQuery] = useState("");
  const invoices = data.invoices.filter((invoice) =>
    `${invoice.invoice_number ?? ""} ${invoice.service_name ?? ""}`
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  const totalCents = data.invoices.reduce(
    (total, invoice) => total + Number(invoice.amount_cents ?? 0),
    0
  );

  return (
    <Panel title="Purchase history" className="customer-invoices">
      <div className="customer-invoice-summary">
        <span>{data.invoices.length} invoice{data.invoices.length === 1 ? "" : "s"}</span>
        <strong>Total billed · {money(totalCents)}</strong>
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
            <span>
              <FileText />
              <strong>{text(invoice.invoice_number)}</strong>
            </span>
            <span>{date(invoice.issued_at)}</span>
            <span>{text(invoice.service_name)}</span>
            <span>
              <strong>{text(invoice.course_code, "N/A")}</strong>
              <small>{text(invoice.course_name, "N/A")}</small>
            </span>
            <span>
              <strong>{money(Number(invoice.amount_cents))}</strong>
              <small className="customer-transaction-status" data-status={String(invoice.status ?? "issued").toLowerCase()}>
                {text(invoice.status, "Issued")}
              </small>
            </span>
            <a
              href={`/api/portals/customer/invoices/${invoice.id}`}
              aria-label={`Download invoice ${text(invoice.invoice_number, shortId(invoice.id))} as PDF`}
            >
              <Download />
              PDF
            </a>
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
    </Panel>
  );
}
