"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CircleDollarSign, History, Loader2, WalletCards } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { StatusBadge } from "../StatusBadge";
import { aiReviewStatus, date, getCustomerInvoiceStatus, getReceiptFileError, getTopupStepError, money, sparklinePoints, text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { EmptyState, Field, Panel } from "../shared";
import { useMotionSafe } from "@/lib/use-motion-safe";

export function Wallet({
  data,
  busy,
  depositAmount,
  setDepositAmount,
  upiId,
  upiQrCode,
  runAction,
  submitDeposit,
  hasMoreTransactions,
  loadMoreTransactions,
}: {
  data: WorkspaceData;
  busy: boolean;
  depositAmount: string;
  setDepositAmount: (value: string) => void;
  upiId: string;
  upiQrCode: string | null;
  runAction: (payload: RecordValue) => Promise<unknown>;
  submitDeposit: (formData: FormData) => Promise<unknown>;
  hasMoreTransactions: boolean;
  loadMoreTransactions: () => Promise<void>;
}) {
  const [depositStep, setDepositStep] = useState(1);
  const [utr, setUtr] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [geminiConsent, setGeminiConsent] = useState(false);
  const [refundDialogOpen, setRefundDialogOpen] = useState(false);
  const [refundConfirmation, setRefundConfirmation] = useState("");
  const [loadingMoreTransactions, setLoadingMoreTransactions] = useState(false);
  const refundFormRef = useRef<HTMLFormElement>(null);
  const walletHeroRef = useRef<HTMLDivElement>(null);
  const { reducedMotion, triggerHaptic } = useMotionSafe();
  const balanceCents = Number(data.wallet.balance_cents ?? 0);
  const [displayBalance, setDisplayBalance] = useState(balanceCents);
  const previousBalance = useRef(balanceCents);
  const credits = data.transactions.filter(
    (transaction) => transaction.transaction_type === "DEPOSIT"
  );
  const debits = data.transactions.filter(
    (transaction) => transaction.transaction_type !== "DEPOSIT"
  );
  const creditTrend = getRecentTransactionAmounts(credits);
  const debitTrend = getRecentTransactionAmounts(debits);

  useEffect(() => {
    if (reducedMotion) {
      previousBalance.current = balanceCents;
      setDisplayBalance(balanceCents);
      return;
    }

    let frame = 0;
    const startBalance = previousBalance.current;
    const startedAt = performance.now();
    const duration = 550;
    const tick = (now: number) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const easedProgress = 1 - (1 - progress) ** 3;
      const nextBalance = Math.round(
        startBalance + (balanceCents - startBalance) * easedProgress
      );
      previousBalance.current = nextBalance;
      setDisplayBalance(nextBalance);
      if (progress < 1) {
        frame = window.requestAnimationFrame(tick);
      } else {
        previousBalance.current = balanceCents;
      }
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [balanceCents, reducedMotion]);

  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreview(null);
      return;
    }
    const previewUrl = URL.createObjectURL(receiptFile);
    setReceiptPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [receiptFile]);

  function chooseReceipt(file?: File) {
    if (!file) return;
    const error = getReceiptFileError(file);
    if (error) {
      setReceiptFile(null);
      setReceiptError(error);
      return;
    }
    setReceiptError(null);
    setReceiptFile(file);
  }

  function advanceDepositStep() {
    const error = getTopupStepError(depositStep, {
      amount: depositAmount,
      utr,
      receipt: receiptFile,
      consent: geminiConsent,
    });
    if (error) {
      setReceiptError(error);
      return;
    }
    setReceiptError(null);
    setDepositStep((step) => Math.min(step + 1, 3));
  }

  return (
    <div className="customer-wallet-layout">
      <div
        ref={walletHeroRef}
        className="customer-wallet-hero"
        onPointerMove={(event) => {
          if (reducedMotion || event.pointerType !== "mouse") return;
          const bounds = event.currentTarget.getBoundingClientRect();
          const x = (event.clientX - bounds.left) / bounds.width;
          const y = (event.clientY - bounds.top) / bounds.height;
          event.currentTarget.style.setProperty(
            "--wallet-rotate-x",
            `${(0.5 - y) * 7}deg`
          );
          event.currentTarget.style.setProperty(
            "--wallet-rotate-y",
            `${(x - 0.5) * 7}deg`
          );
          event.currentTarget.style.setProperty(
            "--wallet-pointer-x",
            `${x * 100}%`
          );
          event.currentTarget.style.setProperty(
            "--wallet-pointer-y",
            `${y * 100}%`
          );
        }}
        onPointerLeave={() => {
          walletHeroRef.current?.style.setProperty("--wallet-rotate-x", "0deg");
          walletHeroRef.current?.style.setProperty("--wallet-rotate-y", "0deg");
          walletHeroRef.current?.style.setProperty("--wallet-pointer-x", "82%");
          walletHeroRef.current?.style.setProperty("--wallet-pointer-y", "18%");
        }}
      >
        <div className="customer-wallet-hero-top">
          <span>
            <WalletCards className="h-5 w-5" />
            Black Market wallet
          </span>
          <small>Secure balance</small>
        </div>
        <p>Available balance</p>
        <strong
          aria-label={`Available balance ${money(balanceCents)}`}
          aria-live="off"
        >
          {money(displayBalance)}
        </strong>
        <div className="customer-wallet-stats">
          <span>
            <ArrowDownLeft />
            <small>Credits shown</small>
            <strong>
              {money(
                credits.reduce(
                  (sum, item) => sum + Number(item.amount_cents ?? 0),
                  0
                )
              )}
            </strong>
            <svg
              className="customer-wallet-sparkline is-credit"
              viewBox="0 0 100 30"
              aria-hidden="true"
              focusable="false"
            >
              <polyline points={sparklinePoints(creditTrend)} />
            </svg>
          </span>
          <span>
            <ArrowUpRight />
            <small>Debits shown</small>
            <strong>
              {money(
                debits.reduce(
                  (sum, item) => sum + Number(item.amount_cents ?? 0),
                  0
                )
              )}
            </strong>
            <svg
              className="customer-wallet-sparkline is-debit"
              viewBox="0 0 100 30"
              aria-hidden="true"
              focusable="false"
            >
              <polyline points={sparklinePoints(debitTrend)} />
            </svg>
          </span>
        </div>
      </div>

      <Panel title="Payment status" className="customer-wallet-add">
        <p className="text-sm leading-6 text-zinc-400">
          Payment updates are read-only in this customer workspace. The Finance team
          or Super Admin confirms settlement and refund status; this page does not
          claim that a payment succeeded.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {data.invoices.slice(0, 4).map((invoice) => (
            <div
              key={String(invoice.id)}
              className="rounded-xl border border-white/10 bg-white/[0.02] p-4"
            >
              <strong className="block text-sm">{text(invoice.invoice_number, "Invoice")}</strong>
              <div className="mt-2">
                <StatusBadge status={getCustomerInvoiceStatus(invoice)} />
              </div>
              <small className="mt-2 block text-zinc-500">
                {text(invoice.service_name)} · {money(Number(invoice.amount_cents ?? 0))}
              </small>
            </div>
          ))}
          {!data.invoices.length && (
            <p className="text-sm text-zinc-500">No customer payment records are currently loaded.</p>
          )}
        </div>
      </Panel>

      <Panel title="Add money" className="customer-wallet-add">
        <ol className="customer-payment-stepper" aria-label="Top-up steps">
          {["Amount", "Payment details", "Review"].map((step, index) => (
            <li
              key={step}
              className={index + 1 <= depositStep ? "is-current" : ""}
              aria-current={index + 1 === depositStep ? "step" : undefined}
            >
              <span>{index + 1}</span>
              <small>{step}</small>
            </li>
          ))}
        </ol>
        <form
          className="customer-topup-layout"
          onSubmit={(event) => {
            event.preventDefault();
            if (!receiptFile || !geminiConsent || !utr.trim()) {
              setDepositStep(2);
              setReceiptError("Complete the payment details before submitting.");
              return;
            }
            const request = new FormData();
            request.set("amountCents", String(Math.round(Number(depositAmount) * 100)));
            request.set("utr", utr.trim());
            request.set("geminiConsent", "true");
            request.set("receipt", receiptFile);
            triggerHaptic();
            void (async () => {
              const result = await submitDeposit(request);
              if (!result) return;
              setDepositStep(1);
              setDepositAmount("");
              setUtr("");
              setReceiptFile(null);
              setGeminiConsent(false);
            })();
          }}
        >
          <div className="customer-topup-controls">
            <label className="customer-field customer-amount-field" htmlFor="deposit-amount">
              <span>Top-up amount</span>
              <span className="customer-amount-input">
                <span aria-hidden="true">₹</span>
                <input
                  id="deposit-amount"
                  name="amount"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="decimal"
                  required
                  value={depositAmount}
                  onChange={(event) => {
                    setDepositAmount(event.currentTarget.value);
                    setReceiptError(null);
                  }}
                />
              </span>
            </label>
            <div className="customer-quick-amounts" aria-label="Quick top-up amounts">
              {[100, 250, 500].map((amount) => (
                <button
                  type="button"
                  key={amount}
                  aria-pressed={depositAmount === String(amount)}
                  onClick={() => {
                    setDepositAmount(String(amount));
                    setReceiptError(null);
                  }}
                >
                  ₹{amount}
                </button>
              ))}
            </div>
            {!upiId && (
              <p className="customer-topup-unavailable" role="status">
                Online top-ups are temporarily unavailable. Please try again later.
              </p>
            )}

            {depositStep === 1 && (
              <div className="customer-topup-actions">
                <button
                  type="button"
                  disabled={!upiId}
                  className="customer-primary-button"
                  onClick={advanceDepositStep}
                >
                  Continue to payment details <ArrowRight />
                </button>
              </div>
            )}

            {depositStep === 2 && (
              <>
                <Field
                  label="UPI transaction / UTR"
                  name="utr"
                  value={utr}
                  onValueChange={(value) => {
                    setUtr(value);
                    setReceiptError(null);
                  }}
                  required
                />
                <label
                  className={`customer-field customer-receipt-dropzone ${receiptFile ? "has-file" : ""}`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    event.currentTarget.dataset.dragging = "true";
                  }}
                  onDragLeave={(event) => {
                    delete event.currentTarget.dataset.dragging;
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    delete event.currentTarget.dataset.dragging;
                    chooseReceipt(event.dataTransfer.files[0]);
                  }}
                >
                  <span>Google Pay receipt screenshot</span>
                  <input
                    type="file"
                    name="receipt"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(event) => chooseReceipt(event.currentTarget.files?.[0])}
                  />
                  <small>
                    {receiptFile?.name || "Choose or drop a JPEG, PNG, or WebP image; up to 5 MB"}
                  </small>
                  {receiptPreview && (
                    <Image
                      src={receiptPreview}
                      alt="Preview of the selected payment receipt"
                      width={128}
                      height={128}
                      unoptimized
                    />
                  )}
                </label>
                <label className="customer-payment-consent">
                  <input
                    type="checkbox"
                    name="geminiConsent"
                    checked={geminiConsent}
                    onChange={(event) => setGeminiConsent(event.currentTarget.checked)}
                    required
                  />
                  <span>
                    I agree to send this receipt image to Google Gemini to extract
                    payment details.
                  </span>
                </label>
                <p className="customer-payment-disclaimer">
                  AI only compares visible receipt details. A match does not prove
                  settlement; the top-up stays pending until payment is confirmed in
                  Google Pay or your bank records.
                </p>
                <div className="customer-topup-actions">
                  <button
                    type="button"
                    className="customer-secondary-button"
                    onClick={() => setDepositStep(1)}
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    className="customer-primary-button"
                    onClick={advanceDepositStep}
                  >
                    Review top-up <ArrowRight />
                  </button>
                </div>
              </>
            )}

            {depositStep === 3 && (
              <div className="customer-topup-review">
                <p>Review your payment details</p>
                <dl>
                  <div><dt>Amount</dt><dd>{money(Math.round(Number(depositAmount) * 100))}</dd></div>
                  <div><dt>UPI transaction / UTR</dt><dd>{utr}</dd></div>
                  <div><dt>Receipt</dt><dd>{receiptFile?.name}</dd></div>
                </dl>
                <div className="customer-topup-actions">
                  <button
                    type="button"
                    className="customer-secondary-button"
                    onClick={() => setDepositStep(2)}
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy || !upiId}
                    className="customer-primary-button"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDollarSign className="h-4 w-4" />}
                    Submit top-up
                  </button>
                </div>
              </div>
            )}
            {receiptError && (
              <p className="customer-form-error" role="alert" aria-live="assertive">
                {receiptError}
              </p>
            )}
          </div>

          <aside className="customer-topup-qr-card" aria-label="UPI payment instructions">
            <p>Scan to pay</p>
            {upiId ? (
              upiQrCode ? (
                <Image
                  src={upiQrCode}
                  alt="UPI payment QR"
                  width={220}
                  height={220}
                  unoptimized
                />
              ) : (
                <p className="customer-form-hint">Enter an amount to generate your UPI QR.</p>
              )
            ) : (
              <p className="customer-form-hint">
                Online top-ups are temporarily unavailable. Please try again later.
              </p>
            )}
            <span>Pay with Google Pay. Your top-up remains pending until verified.</span>
          </aside>
        </form>
      </Panel>

      <Panel title="Transaction history" className="customer-wallet-history">
        <div className="customer-transaction-list">
          {data.transactions.map((transaction) => {
            const isCredit = transaction.transaction_type === "DEPOSIT";
            const reviewStatus = isCredit
              ? aiReviewStatus(transaction.metadata)
              : null;
            return (
              <div key={String(transaction.id)} className="customer-transaction-row">
                <span className={isCredit ? "is-credit" : "is-debit"}>
                  {isCredit ? <ArrowDownLeft /> : <ArrowUpRight />}
                </span>
                <div>
                  <strong>{text(transaction.transaction_type)}</strong>
                  <small>
                    {text(transaction.reference)} · {date(transaction.created_at, true)}
                  </small>
                </div>
                <div>
                  <strong>{isCredit ? "+" : "-"}{money(Number(transaction.amount_cents))}</strong>
                  <StatusBadge
                    status={
                      transaction.transaction_type === "REFUND" &&
                      String(transaction.status).toUpperCase() === "COMPLETED"
                        ? "REFUNDED"
                        : transaction.status
                    }
                  />
                  {reviewStatus && (
                    <small className="customer-ai-review-status">
                      {reviewStatus}
                    </small>
                  )}
                </div>
              </div>
            );
          })}
          {!data.transactions.length && (
            <EmptyState icon={History} title="No transactions" copy="Wallet activity will appear here." />
          )}
          {hasMoreTransactions && (
            <button
              type="button"
              className="customer-secondary-button"
              disabled={loadingMoreTransactions}
              onClick={async () => {
                setLoadingMoreTransactions(true);
                try {
                  await loadMoreTransactions();
                } finally {
                  setLoadingMoreTransactions(false);
                }
              }}
            >
              {loadingMoreTransactions ? "Loading…" : "Load older transactions"}
            </button>
          )}
        </div>
      </Panel>

      <Panel title="Request refund to bank" className="customer-wallet-refund">
        <form
          ref={refundFormRef}
          className="customer-form-grid customer-form-grid-two"
          onSubmit={(event) => {
            event.preventDefault();
            setRefundConfirmation("");
            setRefundDialogOpen(true);
          }}
        >
          <Field label="Refund amount (₹)" name="amount" type="number" min="1" required />
          <Field label="Account holder" name="bankAccountName" required />
          <Field label="Account number" name="bankAccountNumber" required />
          <Field label="IFSC" name="bankIfsc" required />
          <button type="submit" disabled={busy} className="customer-secondary-button">
            Submit refund request
          </button>
        </form>
      </Panel>
      <Dialog
        open={refundDialogOpen}
        onClose={() => setRefundDialogOpen(false)}
        title="Confirm refund request"
      >
        <p className="customer-confirmation-copy">
          Review the refund details carefully. Type REFUND to confirm this request.
        </p>
        <label className="customer-field">
          <span>Type REFUND to continue</span>
          <input
            data-autofocus="true"
            value={refundConfirmation}
            onChange={(event) => setRefundConfirmation(event.target.value)}
            autoComplete="off"
          />
        </label>
        <div className="customer-topup-actions">
          <button
            type="button"
            className="customer-secondary-button"
            onClick={() => setRefundDialogOpen(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="customer-danger-button"
            disabled={busy || refundConfirmation !== "REFUND"}
            onClick={async () => {
              const form = refundFormRef.current;
              if (!form) return;
              const values = new FormData(form);
              const result = await runAction({
                action: "refund",
                amountCents: Number(values.get("amount")) * 100,
                bankAccountName: String(values.get("bankAccountName")),
                bankAccountNumber: String(values.get("bankAccountNumber")),
                bankIfsc: String(values.get("bankIfsc")),
              });
              if (result) {
                setRefundDialogOpen(false);
                setRefundConfirmation("");
                form.reset();
              }
            }}
          >
            Confirm refund request
          </button>
        </div>
      </Dialog>
    </div>
  );
}

function getRecentTransactionAmounts(transactions: RecordValue[]) {
  return transactions
    .slice()
    .sort(
      (left, right) =>
        new Date(String(left.created_at ?? "")).getTime() -
        new Date(String(right.created_at ?? "")).getTime()
    )
    .slice(-7)
    .map((transaction) => Number(transaction.amount_cents ?? 0));
}
