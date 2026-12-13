"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import QRCode from "qrcode";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronRight,
  CircleDollarSign,
  Download,
  FileText,
  Headphones,
  HeartHandshake,
  History,
  LayoutDashboard,
  Loader2,
  Mail,
  MessageCircle,
  Package,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import { CustomerProjectsPanel } from "@/components/customer/CustomerProjectsPanel";

type RecordValue = Record<string, unknown>;

type Product = {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  slug: string;
};

type WorkspaceData = {
  profile: RecordValue | null;
  wallet: { balance_cents: number };
  transactions: RecordValue[];
  orders: RecordValue[];
  invoices: RecordValue[];
  notifications: RecordValue[];
  tickets: RecordValue[];
  feedback: RecordValue[];
  products: Product[];
  activeSessions: RecordValue[];
  deletionRequests: RecordValue[];
  orderHistory: RecordValue[];
  orderMessages: RecordValue[];
  orderFiles: RecordValue[];
  orderRatings: RecordValue[];
};

type TabId =
  | "dashboard"
  | "wallet"
  | "new-order"
  | "orders"
  | "projects"
  | "invoices"
  | "profile"
  | "settings"
  | "support"
  | "feedback";

declare global {
  interface WindowEventMap {
    "nexora:open-tab": CustomEvent<TabId>;
  }
}

function text(value: unknown, fallback = "—") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function isRecordValue(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function aiReviewStatus(metadata: unknown): string | null {
  if (!isRecordValue(metadata) || !isRecordValue(metadata.ai_review)) return null;
  const status = metadata.ai_review.status;
  const labels: Record<string, string> = {
    MATCH: "Receipt details match (payment still pending)",
    MISMATCH: "Receipt details do not match",
    INCONCLUSIVE: "Receipt details could not be confirmed",
    UNAVAILABLE: "AI check unavailable",
    NOT_CONFIGURED: "AI check not configured",
  };
  return typeof status === "string" ? labels[status] ?? null : null;
}

function money(cents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function date(value: unknown, includeTime = false) {
  if (!value) return "—";
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return "—";
  return includeTime
    ? parsed.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : parsed.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

function shortId(value: unknown) {
  const id = String(value ?? "");
  return id ? `#${id.slice(0, 8).toUpperCase()}` : "—";
}

function FormMessage({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      className="customer-toast"
      role="status"
    >
      <Check className="h-4 w-4" />
      {message}
    </motion.div>
  );
}

export function CustomerWorkspaceClient({
  initialData,
  email,
  fullName,
  upiId,
}: {
  initialData: WorkspaceData;
  email: string;
  fullName: string;
  upiId: string;
}) {
  const reducedMotion = useReducedMotion();
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState(
    initialData.products[0]?.id ?? ""
  );
  const [serviceType, setServiceType] = useState(
    initialData.products[0]?.slug ?? "website-creation"
  );
  const [serviceDetails, setServiceDetails] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState<number | "">("");
  const [selectedOrderId, setSelectedOrderId] = useState(
    initialData.orders[0]?.id as string | undefined
  );
  const [depositAmount, setDepositAmount] = useState("");
  const [upiQrCode, setUpiQrCode] = useState<string | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);

  useEffect(() => {
    const openNotifications = () => setNotificationOpen(true);
    const openTab = (event: CustomEvent<TabId>) => setActiveTab(event.detail);
    window.addEventListener("nexora:open-notifications", openNotifications);
    window.addEventListener("nexora:open-tab", openTab);
    return () => {
      window.removeEventListener("nexora:open-notifications", openNotifications);
      window.removeEventListener("nexora:open-tab", openTab);
    };
  }, []);

  const selectedProduct = useMemo(
    () =>
      data.products.find((product) => product.id === selectedProductId),
    [data.products, selectedProductId]
  );
  const orderTotal = Math.max(
    (selectedProduct?.price_cents ?? 0) * Number(quantity || 1),
    0
  );
  const unreadNotifications = data.notifications.filter(
    (notification) => !notification.is_read
  ).length;

  useEffect(() => {
    let active = true;
    const amount = Number(depositAmount);
    if (!upiId || !Number.isFinite(amount) || amount <= 0) {
      setUpiQrCode(null);
      return;
    }
    const upiUrl =
      `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
        "NEXORA Digital Studio"
      )}&am=${amount.toFixed(2)}&cu=INR`;
    QRCode.toDataURL(upiUrl, {
      margin: 2,
      width: 220,
      color: { dark: "#050505", light: "#FFFFFF" },
    })
      .then((value) => {
        if (active) setUpiQrCode(value);
      })
      .catch(() => {
        if (active) setUpiQrCode(null);
      });
    return () => {
      active = false;
    };
  }, [depositAmount, upiId]);

  async function refresh() {
    const response = await fetch("/api/portals/customer/workspace", {
      cache: "no-store",
    });
    if (response.ok) setData(await response.json());
  }

  async function runAction(payload: Record<string, unknown>) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/portals/customer/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Request failed.");
      setMessage("Your changes were saved.");
      await refresh();
      return result;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Request failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submitDeposit(formData: FormData) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/portals/customer/wallet/deposits", {
        method: "POST",
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Top-up submission failed.");
      setMessage(result.message ?? "Top-up submitted and is pending confirmation.");
      await refresh();
      return result;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Top-up submission failed.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function updateServiceDetail(name: string, value: string) {
    setServiceDetails((current) => ({ ...current, [name]: value }));
  }

  async function submitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await runAction({
      action: "order",
      productId: selectedProductId,
      serviceType,
      serviceDetails: { ...serviceDetails, quantity: Number(quantity || 1) },
    });
    if (result?.orderId) {
      setSelectedOrderId(result.orderId);
      setActiveTab("orders");
    }
  }

  const panelMotion = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 18 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -10 },
        transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
      };

  return (
    <div className="customer-workspace">
      <div className="customer-workspace-heading">
        <div>
          <p className="customer-eyebrow">Client workspace</p>
          <h1>
            Welcome back,{" "}
            <span>
              {text(data.profile?.company_name, fullName || email)}
            </span>
          </h1>
          <p>
            Your orders, finances, files, and support—organized in one private
            operating space.
          </p>
        </div>

        <div className="relative">
          <button
            type="button"
            className="customer-notification-trigger"
            onClick={() => setNotificationOpen((open) => !open)}
            aria-expanded={notificationOpen}
          >
            <Bell className="h-4 w-4" />
            <span>{unreadNotifications} unread</span>
            {unreadNotifications > 0 && (
              <span className="customer-notification-dot" />
            )}
          </button>
          <AnimatePresence>
            {notificationOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                className="customer-notification-popover"
              >
                <div className="customer-popover-header">
                  <div>
                    <p>Notifications</p>
                    <span>{unreadNotifications} unread updates</span>
                  </div>
                  {unreadNotifications > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        void runAction({ action: "notifications-read-all" })
                      }
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="customer-popover-list">
                  {data.notifications.slice(0, 6).map((notification) => (
                    <div
                      key={String(notification.id)}
                      className={
                        notification.is_read
                          ? "customer-notification-item"
                          : "customer-notification-item is-unread"
                      }
                    >
                      <button
                        type="button"
                        onClick={() => {
                          void runAction({
                            action: "notification-read",
                            notificationId: notification.id,
                          });
                        }}
                      >
                        <span className="customer-notification-icon">
                          <Bell className="h-3.5 w-3.5" />
                        </span>
                        <span>
                          <strong>{text(notification.title)}</strong>
                          <small>{text(notification.message)}</small>
                          <em>{date(notification.created_at, true)}</em>
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label="Delete notification"
                        className="customer-notification-delete"
                        onClick={() =>
                          void runAction({
                            action: "notification-delete",
                            notificationId: notification.id,
                          })
                        }
                      >
                        <X />
                      </button>
                    </div>
                  ))}
                  {!data.notifications.length && (
                    <p className="customer-empty-copy">No notifications yet.</p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <FormMessage message={message} />

      <AnimatePresence mode="wait">
        <motion.div key={activeTab} {...panelMotion}>
          {activeTab === "dashboard" && (
            <Dashboard
              data={data}
              onOpenProduct={(product) => {
                setSelectedProductId(product.id);
                setServiceType(product.slug);
                setServiceDetails({});
                setQuantity("");
                setActiveTab("new-order");
              }}
            />
          )}

          {activeTab === "wallet" && (
            <Wallet
              data={data}
              busy={busy}
              depositAmount={depositAmount}
              setDepositAmount={setDepositAmount}
              upiId={upiId}
              upiQrCode={upiQrCode}
              runAction={runAction}
              submitDeposit={submitDeposit}
            />
          )}

          {activeTab === "new-order" && (
            <NewOrder
              data={data}
              busy={busy}
              selectedProduct={selectedProduct}
              selectedProductId={selectedProductId}
              setSelectedProductId={setSelectedProductId}
              serviceType={serviceType}
              setServiceType={setServiceType}
              serviceDetails={serviceDetails}
              setServiceDetails={setServiceDetails}
              updateServiceDetail={updateServiceDetail}
              quantity={quantity}
              setQuantity={setQuantity}
              orderTotal={orderTotal}
              submitOrder={submitOrder}
            />
          )}

          {activeTab === "orders" && (
            <Orders
              data={data}
              selectedOrderId={selectedOrderId}
              setSelectedOrderId={setSelectedOrderId}
              busy={busy}
              runAction={runAction}
            />
          )}

          {activeTab === "projects" && <CustomerProjectsPanel />}

          {activeTab === "invoices" && <Invoices data={data} />}

          {activeTab === "profile" && (
            <Profile
              data={data}
              email={email}
              fullName={fullName}
              busy={busy}
              runAction={runAction}
            />
          )}

          {activeTab === "settings" && (
            <SettingsPanel
              data={data}
              busy={busy}
              runAction={runAction}
            />
          )}

          {activeTab === "support" && (
            <Support data={data} busy={busy} runAction={runAction} />
          )}

          {activeTab === "feedback" && (
            <Feedback busy={busy} runAction={runAction} />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Dashboard({
  data,
  onOpenProduct,
}: {
  data: WorkspaceData;
  onOpenProduct: (product: Product) => void;
}) {
  return (
    <div className="customer-dashboard">
      <section className="customer-ideas-panel">
        <div className="customer-ideas-heading">
          <div>
            <p className="customer-eyebrow">Published catalog</p>
            <h2>Explore products and services</h2>
            <p>
              Current offerings and prices from the NEXORA catalog.
            </p>
          </div>
          <span className="customer-catalog-count">
            {data.products.length} available
          </span>
        </div>
        {data.products.length ? (
          <div className="customer-ideas-grid">
            {data.products.slice(0, 3).map((product, index) => (
            <motion.article
              key={product.id}
              whileHover={{ y: -5, rotateX: 1.5, rotateY: -1.5 }}
              transition={{ type: "spring", stiffness: 240, damping: 22 }}
            >
              <span>{String(index + 1).padStart(2, "0")}</span>
              <small>LIVE OFFERING</small>
              <h3>{product.name}</h3>
              <p>{product.description || "Details available in your order workspace."}</p>
              <button type="button" onClick={() => onOpenProduct(product)}>
                Start an order <ArrowUpRight />
              </button>
            </motion.article>
            ))}
          </div>
        ) : (
          <p className="customer-empty-state" role="status">
            No published products are available right now. Please check back
            later or contact NEXORA about a custom project.
          </p>
        )}
      </section>

      <section className="customer-ambient-panel">
        <div className="customer-ambient-copy">
          <p className="customer-eyebrow">Secure workspace</p>
          <h2>Your work, in motion.</h2>
          <p>
            Track every payment, project milestone, and deliverable from a
            unified customer operating system.
          </p>
          <div className="customer-ambient-points">
            <span><ShieldCheck /> Private account isolation</span>
            <span><Sparkles /> Real-time project access</span>
          </div>
        </div>
        <div className="customer-ambient-scene" aria-hidden="true">
          <div className="mx-auto w-full max-w-sm -rotate-2 rounded-2xl border border-white/10 bg-[#0B1120] p-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F8FAFC]">
                Workspace preview
              </span>
              <span className="rounded-full bg-[#22D3EE]/10 px-2 py-1 text-[9px] text-[#22D3EE]">
                Preview
              </span>
            </div>
            <div className="mt-4 rounded-xl border border-white/[0.07] bg-[#101827] p-4">
              <div className="h-2 w-2/3 rounded-full bg-[#22D3EE]/60" />
              <div className="mt-3 h-1.5 w-full rounded-full bg-white/10" />
              <div className="mt-2 h-1.5 w-4/5 rounded-full bg-white/[0.07]" />
              <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full w-3/5 rounded-full bg-gradient-to-r from-[#1677FF] to-[#22D3EE]" />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-white/[0.07] bg-[#101827] p-3">
                <div className="h-1.5 w-1/2 rounded-full bg-white/15" />
                <div className="mt-3 h-2 w-3/4 rounded-full bg-[#8B5CF6]/60" />
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#101827] p-3">
                <div className="h-1.5 w-1/2 rounded-full bg-white/15" />
                <div className="mt-3 h-2 w-3/4 rounded-full bg-[#1677FF]/70" />
              </div>
            </div>
          </div>
          <div className="customer-ambient-label">
            <span>Live workspace</span>
            <strong>Protected</strong>
          </div>
        </div>
      </section>
    </div>
  );
}

function Wallet({
  data,
  busy,
  depositAmount,
  setDepositAmount,
  upiId,
  upiQrCode,
  runAction,
  submitDeposit,
}: {
  data: WorkspaceData;
  busy: boolean;
  depositAmount: string;
  setDepositAmount: (value: string) => void;
  upiId: string;
  upiQrCode: string | null;
  runAction: (payload: RecordValue) => Promise<unknown>;
  submitDeposit: (formData: FormData) => Promise<unknown>;
}) {
  const [receiptName, setReceiptName] = useState("");
  const credits = data.transactions.filter(
    (transaction) => transaction.transaction_type === "DEPOSIT"
  );
  const debits = data.transactions.filter(
    (transaction) => transaction.transaction_type !== "DEPOSIT"
  );

  return (
    <div className="customer-wallet-layout">
      <div className="customer-wallet-hero">
        <div className="customer-wallet-hero-top">
          <span>
            <WalletCards className="h-5 w-5" />
            NEXORA wallet
          </span>
          <small>Secure balance</small>
        </div>
        <p>Available balance</p>
        <strong>{money(data.wallet.balance_cents)}</strong>
        <div className="customer-wallet-stats">
          <span>
            <ArrowDownLeft />
            <small>Credits</small>
            <strong>
              {money(
                credits.reduce(
                  (sum, item) => sum + Number(item.amount_cents ?? 0),
                  0
                )
              )}
            </strong>
          </span>
          <span>
            <ArrowUpRight />
            <small>Debits</small>
            <strong>
              {money(
                debits.reduce(
                  (sum, item) => sum + Number(item.amount_cents ?? 0),
                  0
                )
              )}
            </strong>
          </span>
        </div>
      </div>

      <Panel title="Add money" className="customer-wallet-add">
        <form
          className="customer-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            const values = new FormData(event.currentTarget);
            const receipt = values.get("receipt");
            if (!(receipt instanceof File)) return;
            const request = new FormData();
            request.set(
              "amountCents",
              String(Math.round(Number(values.get("amount")) * 100))
            );
            request.set("utr", String(values.get("utr") ?? ""));
            request.set(
              "geminiConsent",
              values.get("geminiConsent") === "true" ? "true" : "false"
            );
            request.set("receipt", receipt);
            void submitDeposit(request);
          }}
        >
          <Field
            label="Amount (₹)"
            name="amount"
            type="number"
            min="1"
            required
            value={depositAmount}
            onValueChange={setDepositAmount}
          />
          {upiId ? (
            upiQrCode ? (
              <div className="customer-qr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={upiQrCode} alt="UPI payment QR" />
                <span>Pay with Google Pay only, then enter its UTR below.</span>
              </div>
            ) : (
              <p className="customer-form-hint">Enter an amount to generate your UPI QR.</p>
            )
          ) : (
            <p className="customer-form-hint">
              UPI payment ID is not configured yet.
            </p>
          )}
          <Field label="UPI transaction / UTR" name="utr" required />
          <label className="customer-field">
            <span>Google Pay receipt screenshot</span>
            <input
              type="file"
              name="receipt"
              accept="image/jpeg,image/png,image/webp"
              required
              onChange={(event) =>
                setReceiptName(event.currentTarget.files?.[0]?.name ?? "")
              }
            />
            <small>{receiptName || "JPEG, PNG, or WebP; up to 5 MB"}</small>
          </label>
          <label className="customer-payment-consent">
            <input type="checkbox" name="geminiConsent" value="true" required />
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
          <button
            type="submit"
            disabled={busy || !upiId}
            className="customer-primary-button"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDollarSign className="h-4 w-4" />}
            Submit top-up
          </button>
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
                  <small>{text(transaction.status)}</small>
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
        </div>
      </Panel>

      <Panel title="Request refund to bank" className="customer-wallet-refund">
        <form
          className="customer-form-grid customer-form-grid-two"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "refund",
              amountCents: Number(form.get("amount")) * 100,
              bankAccountName: String(form.get("bankAccountName")),
              bankAccountNumber: String(form.get("bankAccountNumber")),
              bankIfsc: String(form.get("bankIfsc")),
            });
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
    </div>
  );
}

function NewOrder({
  data,
  busy,
  selectedProduct,
  selectedProductId,
  setSelectedProductId,
  serviceType,
  setServiceType,
  serviceDetails,
  setServiceDetails,
  updateServiceDetail,
  quantity,
  setQuantity,
  orderTotal,
  submitOrder,
}: {
  data: WorkspaceData;
  busy: boolean;
  selectedProduct?: Product;
  selectedProductId: string;
  setSelectedProductId: (value: string) => void;
  serviceType: string;
  setServiceType: (value: string) => void;
  serviceDetails: Record<string, string>;
  setServiceDetails: (value: Record<string, string>) => void;
  updateServiceDetail: (name: string, value: string) => void;
  quantity: number | "";
  setQuantity: (value: number | "") => void;
  orderTotal: number;
  submitOrder: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const [productSearch, setProductSearch] = useState("");
  const visibleProducts = data.products.filter((product) =>
    `${product.name} ${product.description}`
      .toLocaleLowerCase()
      .includes(productSearch.trim().toLocaleLowerCase())
  );

  return (
    <div className="customer-order-builder">
      <label className="customer-field customer-product-search">
        <span>Find a product or service</span>
        <span className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="search"
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
            placeholder="Search the live catalog"
            aria-label="Search products and services"
          />
        </span>
      </label>
      <div className="customer-service-grid">
        {visibleProducts.map((product) => (
          <motion.button
            type="button"
            key={product.id}
            whileHover={{ y: -5, rotateX: 1.5, rotateY: -1.5 }}
            onClick={() => {
              setSelectedProductId(product.id);
              setServiceType(product.slug);
              setServiceDetails({});
              setQuantity("");
            }}
            className={`customer-service-card ${
              selectedProductId === product.id ? "is-selected" : ""
            }`}
          >
            <span><Sparkles /></span>
            <div>
              <p>{product.name}</p>
              <small>{product.description}</small>
            </div>
            <strong>{money(product.price_cents)}</strong>
            <em>{selectedProductId === product.id ? "Selected" : "Select service"}</em>
          </motion.button>
        ))}
      </div>
      {visibleProducts.length === 0 && (
        <p className="customer-form-hint" role="status">
          No products or services match that search.
        </p>
      )}

      <Panel title="Configure your order" className="customer-order-form">
        <form onSubmit={submitOrder} className="customer-order-form-layout">
          <div className="customer-form-grid">
            {serviceType === "website-creation" && (
              <>
                <Field label="Website name" value={serviceDetails.websiteName ?? ""} onValueChange={(value) => updateServiceDetail("websiteName", value)} required />
                <Field label="Website purpose" value={serviceDetails.websitePurpose ?? ""} onValueChange={(value) => updateServiceDetail("websitePurpose", value)} required />
                <Field label="Reference URL" value={serviceDetails.referenceUrl ?? ""} onValueChange={(value) => updateServiceDetail("referenceUrl", value)} />
                <Field label="Required features" value={serviceDetails.requirements ?? ""} onValueChange={(value) => updateServiceDetail("requirements", value)} required />
              </>
            )}
            {serviceType === "exe-application" && (
              <>
                <Field label="Application name" value={serviceDetails.applicationName ?? ""} onValueChange={(value) => updateServiceDetail("applicationName", value)} required />
                <Field label="Application purpose" value={serviceDetails.applicationPurpose ?? ""} onValueChange={(value) => updateServiceDetail("applicationPurpose", value)} required />
                <Field label="Operating system" value={serviceDetails.operatingSystem ?? ""} onValueChange={(value) => updateServiceDetail("operatingSystem", value)} required />
                <Field label="Required features" value={serviceDetails.requirements ?? ""} onValueChange={(value) => updateServiceDetail("requirements", value)} required />
              </>
            )}
            {serviceType === "ppt-making" && (
              <>
                <Field label="Presentation topic" value={serviceDetails.topic ?? ""} onValueChange={(value) => updateServiceDetail("topic", value)} required />
                <Field label="Number of slides" type="number" value={serviceDetails.slideCount ?? ""} onValueChange={(value) => updateServiceDetail("slideCount", value)} required />
                <Field label="Presentation style" value={serviceDetails.presentationStyle ?? ""} onValueChange={(value) => updateServiceDetail("presentationStyle", value)} required />
                <Field label="Content and requirements" value={serviceDetails.requirements ?? ""} onValueChange={(value) => updateServiceDetail("requirements", value)} required />
              </>
            )}
            <Field label="Quantity" type="number" min="1" max="20" value={quantity === "" ? "" : String(quantity)} onValueChange={(value) => setQuantity(value === "" ? "" : Math.max(1, Math.min(20, Number(value))))} required />
          </div>

          <aside className="customer-order-summary">
            <p>Order summary</p>
            <h3>{selectedProduct?.name ?? "Select a service"}</h3>
            <div>
              <span>Unit price</span>
              <strong>{money(selectedProduct?.price_cents ?? 0)}</strong>
            </div>
            <div>
              <span>Quantity</span>
              <strong>{quantity === "" ? "—" : quantity}</strong>
            </div>
            <div className="customer-order-total">
              <span>Pay from wallet</span>
              <strong>{money(orderTotal)}</strong>
            </div>
            <button
              type="submit"
              disabled={busy || !selectedProduct || data.wallet.balance_cents < orderTotal}
              className="customer-primary-button"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <WalletCards className="h-4 w-4" />}
              Confirm & pay
            </button>
            {data.wallet.balance_cents < orderTotal && (
              <small>Top up your wallet before placing this order.</small>
            )}
          </aside>
        </form>
      </Panel>
    </div>
  );
}

function Orders({
  data,
  selectedOrderId,
  setSelectedOrderId,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  selectedOrderId?: string;
  setSelectedOrderId: (id: string) => void;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  const selectedOrder = data.orders.find(
    (order) => String(order.id) === selectedOrderId
  );

  return (
    <div className="customer-orders-layout">
      <Panel title="All orders" className="customer-order-list">
        {data.orders.map((order) => (
          <button
            type="button"
            key={String(order.id)}
            onClick={() => setSelectedOrderId(String(order.id))}
            className={
              selectedOrderId === order.id
                ? "customer-order-selector is-selected"
                : "customer-order-selector"
            }
          >
            <span><Package /></span>
            <div>
              <strong>{text(order.service_type, "Service order")}</strong>
              <small>{shortId(order.id)} · {date(order.created_at)}</small>
            </div>
            <div>
              <strong>{money(Number(order.amount_cents))}</strong>
              <small>{text(order.status)}</small>
            </div>
            <ChevronRight />
          </button>
        ))}
        {!data.orders.length && (
          <EmptyState icon={Package} title="No orders yet" copy="Create a service order to begin." />
        )}
      </Panel>

      <Panel title="Order details" className="customer-order-detail">
        {selectedOrder ? (
          <OrderDetails
            order={selectedOrder}
            history={data.orderHistory.filter(
              (item) => item.order_id === selectedOrderId
            )}
            messages={data.orderMessages.filter(
              (item) => item.order_id === selectedOrderId
            )}
            files={data.orderFiles.filter(
              (item) => item.order_id === selectedOrderId
            )}
            rating={data.orderRatings.find(
              (item) => item.order_id === selectedOrderId
            )}
            busy={busy}
            runAction={runAction}
          />
        ) : (
          <EmptyState icon={Package} title="Select an order" copy="Choose an order to view its timeline and files." />
        )}
      </Panel>
    </div>
  );
}

function OrderDetails({
  order,
  history,
  messages,
  files,
  rating,
  busy,
  runAction,
}: {
  order: RecordValue;
  history: RecordValue[];
  messages: RecordValue[];
  files: RecordValue[];
  rating?: RecordValue;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  return (
    <div className="customer-order-details">
      <div className="customer-order-hero">
        <div>
          <small>{shortId(order.id)}</small>
          <h3>{text(order.service_type, "Service order")}</h3>
          <p>{date(order.created_at, true)}</p>
        </div>
        <span>{text(order.status)}</span>
      </div>

      <div className="customer-order-metrics">
        <span><small>Amount</small><strong>{money(Number(order.amount_cents))}</strong></span>
        <span><small>Progress</small><strong>{text(order.status)}</strong></span>
        <span><small>Payment</small><strong>{text(order.status) === "PENDING" ? "Pending" : "Paid"}</strong></span>
      </div>

      <div className="customer-order-sections">
        <section>
          <h4>Status timeline</h4>
          <div className="customer-timeline">
            {history.map((item) => (
              <div key={String(item.id)}>
                <span />
                <div>
                  <strong>{text(item.status)}</strong>
                  <p>{text(item.note)}</p>
                  <small>{date(item.created_at, true)}</small>
                </div>
              </div>
            ))}
            {!history.length && <p className="customer-empty-inline">No status updates yet.</p>}
          </div>
        </section>

        <section>
          <h4>Project messages</h4>
          <div className="customer-message-list">
            {messages.map((item) => (
              <div key={String(item.id)}>
                <p>{text(item.message)}</p>
                <small>{date(item.created_at, true)}</small>
              </div>
            ))}
            {!messages.length && <p className="customer-empty-inline">No messages yet.</p>}
          </div>
        </section>

        <section>
          <h4>Delivered files</h4>
          <div className="customer-file-list">
            {files.map((item) => (
              <a key={String(item.id)} href={`/api/portals/customer/files/${item.id}`}>
                <FileText />
                <span>
                  <strong>{text(item.file_name)}</strong>
                  <small>{date(item.created_at, true)}</small>
                </span>
                <Download />
              </a>
            ))}
            {!files.length && <p className="customer-empty-inline">No files delivered yet.</p>}
          </div>
        </section>
      </div>

      <div className="customer-order-actions">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "message",
              orderId: order.id,
              message: String(form.get("message")),
            });
          }}
        >
          <Textarea label="Message the project team" name="message" required />
          <button type="submit" disabled={busy} className="customer-primary-button">
            <MessageCircle /> Send message
          </button>
        </form>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "revision",
              orderId: order.id,
              message: String(form.get("revision")),
            });
          }}
        >
          <Textarea label="Request revision" name="revision" required />
          <button type="submit" disabled={busy} className="customer-secondary-button">
            Submit revision
          </button>
        </form>
      </div>

      {order.status === "COMPLETED" && (
        <form
          className="customer-rating"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "rating",
              orderId: order.id,
              rating: Number(form.get("rating")),
              comment: String(form.get("comment")),
            });
          }}
        >
          <div>
            <p>Rate this delivery</p>
            <span>{rating ? `Your rating: ${String(rating.rating)} / 5` : "Share feedback for your project team."}</span>
          </div>
          <select name="rating" defaultValue={rating ? String(rating.rating) : ""}>
            {!rating && <option value="" disabled>Select rating</option>}
            {[5, 4, 3, 2, 1].map((score) => (
              <option value={score} key={score}>{score} / 5</option>
            ))}
          </select>
          <Textarea label="Comment" name="comment" defaultValue={text(rating?.comment, "")} />
          <button type="submit" disabled={busy} className="customer-primary-button">
            Submit rating
          </button>
        </form>
      )}
    </div>
  );
}

function Invoices({ data }: { data: WorkspaceData }) {
  return (
    <Panel title="Purchase history" className="customer-invoices">
      <div className="customer-invoice-table">
        <div className="customer-invoice-header">
          <span>Invoice</span>
          <span>Date</span>
          <span>Service</span>
          <span>Course</span>
          <span>Amount</span>
          <span>Receipt</span>
        </div>
        {data.invoices.map((invoice) => (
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
            <span>{money(Number(invoice.amount_cents))}</span>
            <a href={`/api/portals/customer/invoices/${invoice.id}`}>
              <Download />
              PDF
            </a>
          </div>
        ))}
        {!data.invoices.length && (
          <EmptyState icon={ReceiptText} title="No invoices yet" copy="Paid orders will generate downloadable invoices." />
        )}
      </div>
    </Panel>
  );
}

function Profile({
  data,
  email,
  fullName,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  email: string;
  fullName: string;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  return (
    <div className="customer-profile-layout">
      <Panel title="Profile information">
        <form
          className="customer-form-grid customer-form-grid-two"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "profile",
              fullName: String(form.get("fullName")),
              registrationNumber: String(form.get("registrationNumber")),
              phone: String(form.get("phone")),
              telegramLink: String(form.get("telegramLink") || ""),
            });
          }}
        >
          <Field label="Full name" name="fullName" defaultValue={text(data.profile?.company_name, fullName)} required />
          <Field label="Registration number" name="registrationNumber" defaultValue={text(data.profile?.registration_number)} required />
          <Field label="Email" defaultValue={email} disabled />
          <Field label="Phone" name="phone" defaultValue={text(data.profile?.phone)} required />
          <Field label="Telegram link" name="telegramLink" defaultValue={text(data.profile?.telegram_link)} />
          <button type="submit" disabled={busy} className="customer-primary-button">
            Save profile
          </button>
        </form>
      </Panel>
    </div>
  );
}

function SettingsPanel({
  data,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  return (
    <div className="customer-settings-layout">
      <Panel title="Preferences">
        <form
          className="customer-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "settings",
              languagePreference: String(form.get("languagePreference")),
              emailNotifications: form.get("emailNotifications") === "on",
              telegramNotifications: form.get("telegramNotifications") === "on",
            });
          }}
        >
          <label className="customer-field">
            <span>Language</span>
            <select name="languagePreference" defaultValue={text(data.profile?.language_preference, "en")}>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
            </select>
          </label>
          <Checkbox label="Email alerts" name="emailNotifications" defaultChecked={Boolean(data.profile?.email_notifications ?? true)} />
          <Checkbox label="Telegram alerts" name="telegramNotifications" defaultChecked={Boolean(data.profile?.telegram_notifications)} />
          <button type="submit" disabled={busy} className="customer-primary-button">
            Save preferences
          </button>
        </form>
      </Panel>

      <Panel title="Active sessions">
        <div className="customer-session-list">
          {data.activeSessions.map((session) => (
            <div key={String(session.id)}>
              <span><ShieldCheck /></span>
              <div>
                <strong>{text(session.device_info)}</strong>
                <small>{text(session.ip_address)} · Last active {date(session.last_active_at, true)}</small>
              </div>
              <em>Active</em>
            </div>
          ))}
          {!data.activeSessions.length && (
            <p className="customer-empty-inline">No active session data.</p>
          )}
        </div>
        <button
          type="button"
          className="customer-secondary-button"
          disabled={busy}
          onClick={() => void runAction({ action: "sessions-sign-out-others" })}
        >
          Sign out other devices
        </button>
      </Panel>

      <Panel title="Delete account" className="customer-delete-panel">
        <p>
          If your wallet has a balance, a refund request is created automatically.
          Your account is deleted only after the administrator completes the refund.
        </p>
        <form
          className="customer-form-grid customer-form-grid-two"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "delete-account",
              reason: String(form.get("reason") || ""),
              bankAccountName: String(form.get("bankAccountName") || ""),
              bankAccountNumber: String(form.get("bankAccountNumber") || ""),
              bankIfsc: String(form.get("bankIfsc") || ""),
            });
          }}
        >
          <Field label="Reason (optional)" name="reason" />
          <Field label="Refund account holder" name="bankAccountName" />
          <Field label="Refund account number" name="bankAccountNumber" />
          <Field label="Refund IFSC" name="bankIfsc" />
          <button type="submit" disabled={busy} className="customer-danger-button">
            Request account deletion
          </button>
        </form>
      </Panel>
    </div>
  );
}

function Support({
  data,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  return (
    <div className="customer-support-layout">
      <Panel title="Support channels">
        <div className="customer-support-channel">
          <span><MessageCircle /></span>
          <div>
            <strong>Site support tickets</strong>
            <p>Track every request in one place.</p>
          </div>
        </div>
        <a className="customer-support-channel" href="https://t.me/nexora_support" target="_blank" rel="noreferrer">
          <span><Sparkles /></span>
          <div>
            <strong>Telegram support</strong>
            <p>@nexora_support</p>
          </div>
          <ArrowUpRight />
        </a>
        <a className="customer-support-channel" href="mailto:support@nexoradigital.studio">
          <span><Mail /></span>
          <div>
            <strong>Email support</strong>
            <p>support@nexoradigital.studio</p>
          </div>
          <ArrowUpRight />
        </a>
        <p className="customer-support-hours">Support hours · 9:00 AM–9:00 PM daily</p>
      </Panel>

      <Panel title="Create a ticket">
        <form
          className="customer-form-grid"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void runAction({
              action: "ticket",
              subject: String(form.get("subject")),
              description: String(form.get("description")),
            });
          }}
        >
          <Field label="Subject" name="subject" required />
          <Textarea label="Describe your issue" name="description" required />
          <button type="submit" disabled={busy} className="customer-primary-button">
            Submit ticket
          </button>
        </form>
      </Panel>

      <Panel title="Your tickets" className="customer-support-tickets">
        {data.tickets.map((ticket) => (
          <div key={String(ticket.id)}>
            <span><Headphones /></span>
            <div>
              <strong>{text(ticket.subject)}</strong>
              <p>{text(ticket.description)}</p>
              <small>{date(ticket.created_at, true)}</small>
            </div>
            <em>{text(ticket.status)}</em>
          </div>
        ))}
        {!data.tickets.length && (
          <EmptyState icon={Headphones} title="No support tickets" copy="Create a ticket when you need help." />
        )}
      </Panel>
    </div>
  );
}

function Feedback({
  busy,
  runAction,
}: {
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  return (
    <Panel title="Share general feedback" className="customer-feedback">
      <form
        className="customer-form-grid"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          void runAction({
            action: "feedback",
            category: String(form.get("category")),
            rating: Number(form.get("rating")),
            message: String(form.get("message")),
          });
        }}
      >
        <label className="customer-field">
          <span>Category</span>
          <select name="category">
            <option>GENERAL</option>
            <option>PRODUCT</option>
            <option>SUPPORT</option>
            <option>PAYMENTS</option>
          </select>
        </label>
        <label className="customer-field">
          <span>Rating</span>
          <select name="rating">
            <option value="5">5 — Excellent</option>
            <option value="4">4 — Good</option>
            <option value="3">3 — Average</option>
            <option value="2">2 — Poor</option>
            <option value="1">1 — Very poor</option>
          </select>
        </label>
        <Textarea label="Feedback" name="message" required />
        <button type="submit" disabled={busy} className="customer-primary-button">
          Submit feedback
        </button>
      </form>
    </Panel>
  );
}

function Panel({
  title,
  action,
  onAction,
  children,
  className = "",
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`customer-panel ${className}`}>
      <header>
        <h2>{title}</h2>
        {action && (
          <button type="button" onClick={onAction}>
            {action} <ArrowRight />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

function EmptyState({
  icon: Icon,
  title,
  copy,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  copy: string;
}) {
  return (
    <div className="customer-empty-state">
      <span><Icon /></span>
      <strong>{title}</strong>
      <p>{copy}</p>
    </div>
  );
}

function Field({
  label,
  value,
  defaultValue,
  onValueChange,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <label className="customer-field">
      <span>{label}</span>
      <input
        value={value}
        defaultValue={defaultValue}
        onChange={(event) => onValueChange?.(event.target.value)}
        {...props}
      />
    </label>
  );
}

function Textarea({
  label,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="customer-field">
      <span>{label}</span>
      <textarea {...props} />
    </label>
  );
}

function Checkbox({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="customer-checkbox">
      <input type="checkbox" {...props} />
      <span>{label}</span>
    </label>
  );
}
