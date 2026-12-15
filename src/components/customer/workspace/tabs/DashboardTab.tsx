"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, ArrowUpRight, Check, ShieldCheck, Sparkles } from "lucide-react";
import { CustomerPortalScene } from "@/components/customer/CustomerPortalScene";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";
import { date, text } from "../workspace-model";
import type { Product, WorkspaceData } from "../workspace-model";

export function Dashboard({
  data,
  onOpenProduct,
}: {
  data: WorkspaceData;
  onOpenProduct: (product: Product) => void;
}) {
  const { reducedMotion: reduceMotion } = useMotionSafe();
  const activeOrders = data.orders.filter(
    (order) => !["COMPLETED", "CANCELLED", "REJECTED"].includes(String(order.status).toUpperCase())
  ).length;
  const latestOrder = data.orders[0];
  const activeStage = latestOrder ? getOrderStage(latestOrder.status) : -1;

  return (
    <div className="customer-dashboard">
      <section className="customer-dashboard-stats" aria-label="Workspace overview">
        <DashboardStat label="Total orders" value={data.orders.length} />
        <DashboardStat label="In progress" value={activeOrders} />
        <DashboardStat label="Invoices" value={data.invoices.length} />
        <DashboardStat
          label="Unread updates"
          value={data.notifications.filter((notification) => !notification.is_read).length}
        />
      </section>

      <section className="customer-order-pipeline" aria-labelledby="customer-order-pipeline-title">
        <div className="customer-section-heading">
          <div>
            <p className="customer-eyebrow">Project pulse</p>
            <h2 id="customer-order-pipeline-title">Your work, in motion.</h2>
          </div>
          {latestOrder ? (
            <span className="customer-pipeline-current-status">
              {text(latestOrder.status, "Order received")}
            </span>
          ) : (
            <button type="button" onClick={() => onOpenProduct(data.products[0])} disabled={!data.products.length}>
              Start your first order <ArrowRight />
            </button>
          )}
        </div>
        <ol
          className="customer-pipeline-steps"
          aria-label={latestOrder ? `Latest order status: ${text(latestOrder.status)}` : "No active order"}
        >
          {["Placed", "Confirmed", "In progress", "In review", "Delivered"].map(
            (label, index) => (
              <li
                key={label}
                className={index <= activeStage ? "is-complete" : ""}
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
            {data.products.length} available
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
          <CustomerPortalScene />
          <div className="customer-ambient-label">
            <span>Live workspace</span>
            <strong>Protected</strong>
          </div>
        </div>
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

function DashboardStat({ label, value }: { label: string; value: number }) {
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
