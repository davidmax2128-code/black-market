"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  FileText,
  Headphones,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { CustomerPortalScene } from "@/components/customer/CustomerPortalScene";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";
import {
  getCustomerDashboardMetrics,
  getCustomerInvoiceStatus,
  getCustomerOrderStatus,
  date,
  money,
  shortId,
  text,
} from "../workspace-model";
import type { Product, WorkspaceData } from "../workspace-model";
import { StatusBadge } from "../StatusBadge";
import type { CustomerWorkspaceTab } from "@/lib/customer/navigation";

export function Dashboard({
  data,
  onOpenProduct,
  onOpenTab,
  onOpenOrder,
}: {
  data: WorkspaceData;
  onOpenProduct: (product: Product) => void;
  onOpenTab: (tab: CustomerWorkspaceTab) => void;
  onOpenOrder: (id: string) => void;
}) {
  const { reducedMotion: reduceMotion } = useMotionSafe();
  const metrics = getCustomerDashboardMetrics(data);
  const latestOrder = data.orders[0];
  const activeStage = latestOrder ? getOrderStage(latestOrder.status) : -1;

  return (
    <div className="customer-dashboard">
      <section className="customer-dashboard-stats" aria-label="Active work">
        <DashboardStat label="Total orders" value={metrics.totalOrders} />
        <DashboardStat label="Active orders" value={metrics.activeOrders} />
        <DashboardStat label="Active projects" value={metrics.activeProjects} />
        <DashboardStat label="Completed projects" value={metrics.completedProjects} />
      </section>

      <section className="customer-ambient-panel">
        <div className="customer-ambient-copy">
          <p className="customer-eyebrow">Secure workspace</p>
          <h2>A focused workspace for every project.</h2>
          <p>
            Track every payment, project milestone, and deliverable from a
            unified customer operating system.
          </p>
          <div className="customer-ambient-points">
            <span><ShieldCheck /> Private account isolation</span>
            <span><Sparkles /> Real-time project access</span>
          </div>
        </div>
        <div className="customer-ambient-scene">
          <CustomerPortalScene stage={activeStage} />
          <div className="customer-ambient-label">
            <span>Live workspace</span>
            <strong>Protected</strong>
          </div>
        </div>
      </section>

      <nav className="customer-dashboard-quick-actions" aria-label="Quick actions">
        <button type="button" onClick={() => onOpenTab("new-order")}>
          <ShoppingBag aria-hidden="true" />
          <span>Explore services</span>
          <ArrowUpRight aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onOpenTab("orders")}>
          <Package aria-hidden="true" />
          <span>Track orders</span>
          <ArrowUpRight aria-hidden="true" />
        </button>
        <button type="button" onClick={() => onOpenTab("support")}>
          <Headphones aria-hidden="true" />
          <span>Contact support</span>
          <ArrowUpRight aria-hidden="true" />
        </button>
      </nav>

      <section className="customer-order-pipeline" aria-labelledby="customer-order-pipeline-title">
        <div className="customer-section-heading">
          <div>
            <p className="customer-eyebrow">Project pulse</p>
            <h2 id="customer-order-pipeline-title">Your work, in motion.</h2>
          </div>
          {latestOrder ? (
            <StatusBadge status={getCustomerOrderStatus(latestOrder)} />
          ) : (
            <button type="button" onClick={() => onOpenProduct(data.products[0])} disabled={!data.products.length}>
              Start your first order <ArrowRight />
            </button>
          )}
        </div>
        <ol
          className="customer-pipeline-steps"
          aria-label={latestOrder ? `Latest order status: ${text(latestOrder.status)}` : "No active order"}
          style={{
            "--pipeline-progress":
              activeStage < 0 ? "0%" : `${(activeStage / 4) * 82}%`,
          } as React.CSSProperties}
        >
          {["Placed", "Confirmed", "In progress", "In review", "Delivered"].map(
            (label, index) => (
              <li
                key={label}
                className={[
                  index <= activeStage ? "is-complete" : "",
                  !reduceMotion && index === activeStage ? "is-animated" : "",
                ].filter(Boolean).join(" ")}
                aria-current={index === activeStage ? "step" : undefined}
              >
                <span>{index < activeStage ? <Check aria-hidden="true" /> : index + 1}</span>
                <small>{label}</small>
              </li>
            )
          )}
        </ol>
        {!latestOrder && (
          <p className="customer-pipeline-empty">
            Your project milestones will appear here after you place an order.
          </p>
        )}
      </section>

      <div className="customer-dashboard-records">
        <section className="customer-recent-orders" aria-labelledby="customer-recent-orders-title">
          <div className="customer-section-heading">
            <div>
              <p className="customer-eyebrow">Your activity</p>
              <h2 id="customer-recent-orders-title">Recent orders</h2>
            </div>
            <button type="button" onClick={() => onOpenTab("orders")}>
              All orders <ArrowRight aria-hidden="true" />
            </button>
          </div>
          {data.orders.length ? (
            <ul>
              {data.orders.slice(0, 3).map((order) => (
                <li key={String(order.id)} className="customer-dashboard-order-row">
                  <button
                    type="button"
                    onClick={() => onOpenOrder(String(order.id))}
                  >
                    <span className="customer-dashboard-record-icon">
                      <Package aria-hidden="true" />
                    </span>
                    <span className="customer-dashboard-record-copy">
                      <strong className="customer-dashboard-record-title">
                        {text(order.service_type, "Service order")}
                      </strong>
                      <small className="customer-dashboard-record-subtitle">
                        <span className="customer-dashboard-record-number">
                          #{shortId(order.id)}
                        </span>
                        <span
                          className="customer-dashboard-record-separator"
                          aria-hidden="true"
                        >
                          ·
                        </span>
                        <span className="customer-dashboard-record-date">
                          {date(order.created_at)}
                        </span>
                      </small>
                    </span>
                    <span className="customer-dashboard-record-meta">
                      <strong className="customer-dashboard-record-amount">
                        {money(Number(order.amount_cents ?? 0))}
                      </strong>
                      <StatusBadge status={getCustomerOrderStatus(order)} />
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="customer-empty-inline">Your orders will appear here after you place one.</p>
          )}
        </section>

        <section className="customer-recent-invoices" aria-labelledby="customer-recent-invoices-title">
          <div className="customer-section-heading">
            <div>
              <p className="customer-eyebrow">Billing</p>
              <h2 id="customer-recent-invoices-title">Recent invoices</h2>
            </div>
            <button type="button" onClick={() => onOpenTab("invoices")}>
              Purchase history <ArrowRight aria-hidden="true" />
            </button>
          </div>
          {data.invoices.length ? (
            <ul>
              {data.invoices.slice(0, 3).map((invoice) => (
                <li key={String(invoice.id)} className="customer-dashboard-invoice-row">
                  <span className="customer-dashboard-record-icon">
                    <FileText aria-hidden="true" />
                  </span>
                  <span className="customer-dashboard-record-copy">
                    <strong className="customer-dashboard-record-title">
                      {text(invoice.invoice_number, shortId(invoice.id))}
                    </strong>
                    <small className="customer-dashboard-record-date">
                      {date(invoice.issued_at)}
                    </small>
                  </span>
                  <span className="customer-dashboard-record-meta">
                    <strong className="customer-dashboard-record-amount">
                      {money(Number(invoice.amount_cents ?? 0))}
                    </strong>
                    <StatusBadge status={getCustomerInvoiceStatus(invoice)} />
                    {getCustomerInvoiceStatus(invoice) === "REFUNDED" && (
                      <small className="customer-dashboard-record-refund">
                        Refunded{" "}
                        {money(Number(invoice.refund_amount_cents ?? invoice.amount_cents))}
                        {" · "}
                        {invoice.refunded_at
                          ? date(invoice.refunded_at)
                          : "Refund date unavailable"}
                      </small>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="customer-empty-inline">Invoices appear here when available.</p>
          )}
        </section>
      </div>

      <section className="customer-ideas-panel">
        <div className="customer-ideas-heading">
          <div>
            <p className="customer-eyebrow">Published catalog</p>
            <h2>Explore products and services</h2>
            <p>
              Current offerings and prices from the Black Market catalog.
            </p>
          </div>
          <span className="customer-catalog-count">
            {data.dashboardSummary?.productCount ?? data.products.length} available
          </span>
        </div>
        {data.products.length ? (
          <div className="customer-ideas-grid">
            {data.products.slice(0, 3).map((product, index) => (
            <motion.article
              key={product.id}
              whileHover={
                reduceMotion ? undefined : { y: -5, rotateX: 1.5, rotateY: -1.5 }
              }
              transition={
                reduceMotion
                  ? { duration: MOTION_TOKENS.duration.instant }
                  : MOTION_TOKENS.spring.card
              }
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
            later or contact Black Market about a custom project.
          </p>
        )}
      </section>

      <section className="customer-recent-activity" aria-labelledby="customer-recent-activity-title">
        <div className="customer-section-heading">
          <div>
            <p className="customer-eyebrow">Latest updates</p>
            <h2 id="customer-recent-activity-title">Recent activity</h2>
          </div>
        </div>
        {data.notifications.length ? (
          <ul>
            {data.notifications.slice(0, 4).map((notification) => (
              <li key={String(notification.id)}>
                <span className={notification.is_read ? "" : "is-unread"} />
                <div>
                  <strong>{text(notification.title, "Workspace update")}</strong>
                  <p>{text(notification.message)}</p>
                </div>
                <time dateTime={String(notification.created_at ?? "")}>
                  {date(notification.created_at, true)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="customer-empty-inline">Your latest project and payment updates will appear here.</p>
        )}
      </section>
    </div>
  );
}

function DashboardStat({
  label,
  value,
  detail,
}: {
  label: string;
  value: number;
  detail?: string;
}) {
  const { reducedMotion } = useMotionSafe();
  const [displayValue, setDisplayValue] = useState(reducedMotion ? value : 0);

  React.useEffect(() => {
    if (reducedMotion) {
      setDisplayValue(value);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const duration = 520;
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      setDisplayValue(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [reducedMotion, value]);

  return (
    <article className="customer-dashboard-stat">
      <span>{label}</span>
      <strong aria-label={String(value)} aria-live="off">
        {displayValue.toLocaleString("en-IN")}
      </strong>
      {detail && <small>{detail} outstanding</small>}
    </article>
  );
}

function getOrderStage(status: unknown) {
  const normalized = String(status ?? "").toUpperCase().replaceAll(" ", "_");
  if (["DELIVERED", "CLOSED", "COMPLETED"].includes(normalized)) return 4;
  if (["IN_REVIEW", "REVIEW", "UNDER_REVIEW"].includes(normalized)) return 3;
  if (["IN_PROGRESS", "STARTED"].includes(normalized)) return 2;
  if (["CONFIRMED", "APPROVED", "PROCESSING"].includes(normalized)) return 1;
  return 0;
}
