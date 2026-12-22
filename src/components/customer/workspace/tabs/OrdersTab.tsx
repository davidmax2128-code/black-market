"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Download, FileText, LoaderCircle, MessageCircle, Package, SlidersHorizontal, Star } from "lucide-react";
import { motion } from "framer-motion";
import { Dialog } from "@/components/ui/Dialog";
import {
  date,
  getCustomerOrderStatus,
  getCustomerStatusPresentation,
  getCustomerOrderTimeline,
  money,
  shortId,
  text,
} from "../workspace-model";
import type {
  RecordValue,
  WorkspaceData,
  WorkspaceOrderFilters,
} from "../workspace-model";
import { StatusBadge } from "../StatusBadge";
import { EmptyState, Panel, Textarea } from "../shared";
import { useMotionSafe } from "@/lib/use-motion-safe";
import { PaymentReceipt, type ManualPaymentReceipt } from "../PaymentReceipt";

export function Orders({
  data,
  selectedOrderId,
  setSelectedOrderId,
  detailRevision,
  busy,
  runAction,
  hasMoreOrders,
  loadMoreOrders,
  onFiltersChange,
  onRetryOrder,
  onContinuePayment,
  onContactSupport,
}: {
  data: WorkspaceData;
  selectedOrderId?: string;
  setSelectedOrderId: (id: string) => void;
  detailRevision: number;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
  hasMoreOrders: boolean;
  loadMoreOrders: (filters: WorkspaceOrderFilters) => Promise<void>;
  onFiltersChange: (filters: WorkspaceOrderFilters) => Promise<void>;
  onRetryOrder: (order: RecordValue) => void;
  onContinuePayment: (order: RecordValue) => void;
  onContactSupport: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [detailRequestVersion, setDetailRequestVersion] = useState(0);
  const [orderDetails, setOrderDetails] = useState<{
    orderId: string;
    orderHistory: RecordValue[];
    orderMessages: RecordValue[];
    orderFiles: RecordValue[];
    orderRatings: RecordValue[];
    paymentSubmission: ManualPaymentReceipt | null;
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const filtersInitialized = useRef(false);
  const selectedOrder = data.orders.find(
    (order) => String(order.id) === selectedOrderId
  );

  useEffect(() => {
    if (!filtersInitialized.current) {
      filtersInitialized.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      void onFiltersChange({ query, status: statusFilter, sortOrder });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [onFiltersChange, query, sortOrder, statusFilter]);

  useEffect(() => {
    if (!selectedOrderId) {
      setOrderDetails(null);
      setDetailsLoading(false);
      setDetailsError(null);
      return;
    }

    const controller = new AbortController();
    let active = true;
    let timedOut = false;
    setOrderDetails(null);
    setDetailsLoading(true);
    setDetailsError(null);
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12000);

    void fetch(
      `/api/portals/customer/workspace?orderId=${encodeURIComponent(selectedOrderId)}`,
      { cache: "no-store", signal: controller.signal }
    )
      .then(async (response) => {
        const payload = (await response.json()) as {
          orderHistory?: RecordValue[];
          orderMessages?: RecordValue[];
          orderFiles?: RecordValue[];
          orderRatings?: RecordValue[];
          paymentSubmission?: ManualPaymentReceipt | null;
          error?: string;
          code?: string;
        };
        if (!response.ok) {
          if (
            response.status === 401 &&
            ["SESSION_EXPIRED", "SESSION_REVOKED", "UNAUTHENTICATED"].includes(
              payload.code ?? ""
            )
          ) {
            const reason =
              payload.code === "SESSION_REVOKED"
                ? "session_revoked"
                : "session_expired";
            router.replace(`/customer/login?reason=${reason}`);
            return;
          }
          throw new Error(payload.error ?? "Could not load this order's details.");
        }
        if (active) {
          setOrderDetails({
            orderId: selectedOrderId,
            orderHistory: payload.orderHistory ?? [],
            orderMessages: payload.orderMessages ?? [],
            orderFiles: payload.orderFiles ?? [],
            orderRatings: payload.orderRatings ?? [],
            paymentSubmission: payload.paymentSubmission ?? null,
          });
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        setDetailsError(
          timedOut
            ? "Loading order details timed out. Please retry."
            : error instanceof Error
              ? error.message
              : "Could not load this order's details."
        );
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (active) setDetailsLoading(false);
      });

    return () => {
      window.clearTimeout(timeout);
      active = false;
      controller.abort();
    };
  }, [selectedOrderId, detailRequestVersion, detailRevision, router]);

  const visibleOrders = data.orders
    .filter((order) => {
      const matchesQuery =
        `${order.service_type ?? ""} ${order.id ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      const matchesStatus =
        statusFilter === "ALL" ||
        getCustomerOrderStatus(order) === statusFilter;
      return matchesQuery && matchesStatus;
    })
    .sort((left, right) => {
      const direction = sortOrder === "newest" ? -1 : 1;
      return (
        direction *
        (new Date(String(left.created_at)).getTime() -
          new Date(String(right.created_at)).getTime())
      );
    });
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(visibleOrders.length / pageSize));
  const pageOrders = visibleOrders.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="customer-orders-layout">
      <Panel title="All orders" className="customer-order-list">
        <div className="customer-order-filters">
          <label className="customer-field customer-order-search">
            <span>Search orders</span>
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Service or complete order ID"
            />
          </label>
          <label className="customer-field customer-order-filter-option">
            <span>Status</span>
            <select value={statusFilter} onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}>
              <option value="ALL">All statuses</option>
              {[
                "PENDING",
                "PROCESSING",
                "PAID",
                "COMPLETED",
                "FAILED",
                "CANCELLED",
                "REFUNDED",
              ].map((status) => (
                <option key={status} value={status}>
                  {getCustomerStatusPresentation(status).label}
                </option>
              ))}
            </select>
          </label>
          <label className="customer-field customer-order-filter-option">
            <span>Sort by date</span>
            <select value={sortOrder} onChange={(event) => {
              setSortOrder(event.target.value as "newest" | "oldest");
              setPage(1);
            }}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>
          <button
            type="button"
            className="customer-order-filter-trigger"
            onClick={() => setFiltersOpen(true)}
            aria-label="Open order filters"
          >
            <SlidersHorizontal aria-hidden="true" />
            Filters
            {(statusFilter !== "ALL" || sortOrder !== "newest") && (
              <span aria-label="Filters active">•</span>
            )}
          </button>
        </div>
        <Dialog
          open={filtersOpen}
          onClose={() => setFiltersOpen(false)}
          title="Filter and sort orders"
          className="customer-order-filter-dialog"
        >
          <div className="customer-order-filter-dialog-fields">
            <label className="customer-field">
              <span>Status</span>
              <select value={statusFilter} onChange={(event) => {
                setStatusFilter(event.target.value);
                setPage(1);
              }}>
                <option value="ALL">All statuses</option>
                {[
                  "PENDING",
                  "PROCESSING",
                  "PAID",
                  "COMPLETED",
                  "FAILED",
                  "CANCELLED",
                  "REFUNDED",
                ].map((status) => (
                  <option key={status} value={status}>
                    {getCustomerStatusPresentation(status).label}
                  </option>
                ))}
              </select>
            </label>
            <label className="customer-field">
              <span>Sort by date</span>
              <select value={sortOrder} onChange={(event) => {
                setSortOrder(event.target.value as "newest" | "oldest");
                setPage(1);
              }}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </label>
            <button type="button" className="customer-primary-button" onClick={() => setFiltersOpen(false)}>
              Show {visibleOrders.length} orders
            </button>
          </div>
        </Dialog>
        <p className="customer-order-result-count" role="status">
          {visibleOrders.length} order{visibleOrders.length === 1 ? "" : "s"}
        </p>
        {pageOrders.map((order) => (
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
              <StatusBadge status={getCustomerOrderStatus(order)} />
            </div>
            <ChevronRight />
          </button>
        ))}
        {!visibleOrders.length && (
          <EmptyState icon={Package} title="No orders yet" copy="Create a service order to begin." />
        )}
        {visibleOrders.length > pageSize && (
          <div className="customer-order-pagination" aria-label="Order pages">
            <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>
              <ChevronRight className="rotate-180" aria-hidden="true" />
              Previous
            </button>
            <span aria-live="polite">Page {page} of {pageCount}</span>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)}>
              Next <ChevronRight aria-hidden="true" />
            </button>
          </div>
        )}
        {hasMoreOrders && (
          <button
            type="button"
            className="customer-secondary-button"
            disabled={loadingMoreOrders}
            onClick={async () => {
              setLoadingMoreOrders(true);
              try {
                await loadMoreOrders({
                  query,
                  status: statusFilter,
                  sortOrder,
                });
              } finally {
                setLoadingMoreOrders(false);
              }
            }}
          >
            {loadingMoreOrders ? (
              <>
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                Loading orders
              </>
            ) : (
              "Load older orders"
            )}
          </button>
        )}
      </Panel>

      <Panel title="Order details" className="customer-order-detail">
        {selectedOrder ? (
          detailsLoading ? (
            <p role="status">Loading order details…</p>
          ) : detailsError ? (
            <div role="alert" className="customer-form-error">
              <p>{detailsError}</p>
              <button
                type="button"
                className="customer-secondary-button"
                onClick={() => setDetailRequestVersion((version) => version + 1)}
              >
                Try again
              </button>
            </div>
          ) : orderDetails && orderDetails.orderId === selectedOrderId ? (
            <OrderDetails
              order={selectedOrder}
              history={orderDetails.orderHistory}
              messages={orderDetails.orderMessages}
              files={orderDetails.orderFiles}
              rating={orderDetails.orderRatings[0]}
              paymentSubmission={orderDetails.paymentSubmission}
              busy={busy}
              runAction={runAction}
              onRetryOrder={() => onRetryOrder(selectedOrder)}
              onContinuePayment={() => onContinuePayment(selectedOrder)}
              onContactSupport={onContactSupport}
            />
          ) : (
            <p role="status">Loading order details…</p>
          )
        ) : (
          <EmptyState icon={Package} title="Select an order" copy="Choose an order to view its timeline and files." />
        )}
      </Panel>
    </div>
  );
}

export function OrderDetails({
  order,
  history,
  messages,
  files,
  rating,
  paymentSubmission,
  busy,
  runAction,
  onRetryOrder,
  onContinuePayment,
  onContactSupport,
}: {
  order: RecordValue;
  history: RecordValue[];
  messages: RecordValue[];
  files: RecordValue[];
  rating?: RecordValue;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
  onRetryOrder: () => void;
  onContinuePayment: () => void;
  onContactSupport: () => void;
  paymentSubmission: ManualPaymentReceipt | null;
}) {
  const [revisionDialogOpen, setRevisionDialogOpen] = useState(false);
  const [revisionMessage, setRevisionMessage] = useState("");
  const [cancellationBusy, setCancellationBusy] = useState(false);
  const [cancellationNotice, setCancellationNotice] = useState<string | null>(null);
  const [ratingValue, setRatingValue] = useState(
    normalizeRating(rating?.rating)
  );
  const messageListRef = useRef<HTMLDivElement>(null);
  const { reducedMotion } = useMotionSafe();
  const orderStatus = getCustomerOrderStatus(order);
  const orderStatusKind = getCustomerStatusPresentation(orderStatus).kind;
  const timeline = getCustomerOrderTimeline(order.status, history);
  const outcomeHistory = [...history]
    .reverse()
    .find((item) =>
      orderStatusKind === "failed"
        ? ["FAILED", "REJECTED"].includes(String(item.status).toUpperCase())
        : ["CANCELLED", "CANCELED"].includes(String(item.status).toUpperCase())
    );

  useEffect(() => {
    setRatingValue(normalizeRating(rating?.rating));
  }, [order.id, rating?.rating]);

  useEffect(() => {
    const list = messageListRef.current;
    if (!list) return;
    list.scrollTo({
      top: list.scrollHeight,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [messages.length, reducedMotion]);

  async function requestCancellation() {
    const reason = window.prompt(
      "Why do you want to cancel this pending order?",
      ""
    );
    if (reason === null) return;

    setCancellationBusy(true);
    setCancellationNotice(null);
    try {
      const response = await fetch(
        `/api/portals/customer/orders/${encodeURIComponent(String(order.id))}/cancellation-request`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason }),
        }
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not submit cancellation request.");
      setCancellationNotice("Cancellation request sent to Finance.");
    } catch (error) {
      setCancellationNotice(
        error instanceof Error ? error.message : "Could not submit cancellation request."
      );
    } finally {
      setCancellationBusy(false);
    }
  }

  return (
    <div className="customer-order-details">
      <div className="customer-order-hero">
        <div>
          <small>{shortId(order.id)}</small>
          <h3>{text(order.service_type, "Service order")}</h3>
          <p>{date(order.created_at, true)}</p>
        </div>
        <StatusBadge status={orderStatus} />
      </div>

      <div className="customer-order-metrics">
        <span><small>Amount</small><strong>{money(Number(order.amount_cents))}</strong></span>
        <span><small>Order status</small><StatusBadge status={orderStatus} /></span>
        <span>
          <small>Payment</small>
          <StatusBadge status={order.payment_status ?? order.status} />
        </span>
      </div>

      {paymentSubmission && (
        <PaymentReceipt
          receipt={paymentSubmission}
          serviceName={text(order.service_type, "Service order")}
        />
      )}
      {orderStatus === "PENDING" && (
        <div className="customer-order-outcome">
          <p>Changed your mind? Submit a cancellation request for Finance approval.</p>
          <button
            type="button"
            disabled={cancellationBusy}
            onClick={() => void requestCancellation()}
            className="rounded-lg border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-100 disabled:opacity-50"
          >
            {cancellationBusy ? "Submitting…" : "Request cancellation"}
          </button>
          {cancellationNotice && (
            <p className="mt-2 text-sm text-white/70" role="status">
              {cancellationNotice}
            </p>
          )}
        </div>
      )}
      {Number(order.amount_cents ?? 0) > 0 &&
        orderStatus === "PENDING" &&
        paymentSubmission?.status !== "PENDING" &&
        paymentSubmission?.status !== "APPROVED" && (
          <div className="customer-order-outcome">
            <p>
              {paymentSubmission?.status === "REJECTED"
                ? "Finance could not verify the submitted reference. Check the note above, then submit your payment details again."
                : "Submit your UPI reference and optional screenshot after paying to receive a payment receipt."}
            </p>
            <button type="button" className="customer-primary-button" onClick={onContinuePayment}>
              {paymentSubmission?.status === "REJECTED" ? "Submit payment again" : "Continue payment"}
            </button>
          </div>
        )}

      {orderStatusKind === "failed" && (
        <div className="customer-order-outcome" role="status">
          <StatusBadge status={orderStatus} />
          <p>
            {text(
              outcomeHistory?.note,
              "The payment could not be completed."
            )}
          </p>
          <p>Next step: create a new order and try again.</p>
          <button
            type="button"
            className="customer-primary-button"
            onClick={onRetryOrder}
          >
            Create a replacement order
          </button>
        </div>
      )}
      {orderStatusKind === "cancelled" && (
        <div className="customer-order-outcome" role="status">
          <StatusBadge status={orderStatus} />
          <p>
            {text(outcomeHistory?.note, "This order was cancelled.")}
          </p>
          <p>Next step: contact support if you need help with this order.</p>
          <button
            type="button"
            className="customer-secondary-button"
            onClick={onContactSupport}
          >
            Contact support
          </button>
        </div>
      )}
      {orderStatusKind === "refunded" && (
        <p className="customer-order-refund">
          Refunded {money(Number(order.refund_amount_cents ?? order.amount_cents))}
          {" · "}
          {date(order.refunded_at ?? order.updated_at)}
        </p>
      )}

      <div className="customer-order-sections">
        <section>
          <h4>Status timeline</h4>
          <ol className="customer-timeline" aria-label="Order progress timeline">
            {timeline.map((stage) => (
              <li
                key={stage.key}
                className={[
                  stage.complete ? "is-complete" : "",
                  stage.current ? "is-current" : "",
                ].filter(Boolean).join(" ")}
                aria-current={stage.current ? "step" : undefined}
              >
                <span>{stage.complete ? <Star aria-hidden="true" /> : ""}</span>
                <div>
                  <strong>{stage.label}</strong>
                  {stage.complete || stage.current ? (
                    <small>{stage.current ? "Current stage" : "Completed"}</small>
                  ) : (
                    <small>Upcoming</small>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section>
          <h4>Project messages</h4>
          <div
            ref={messageListRef}
            className="customer-message-list"
            role="log"
            aria-label="Project message thread"
            aria-live="polite"
            aria-relevant="additions"
          >
            {messages.map((item) => (
              <div
                key={String(item.id)}
                className={String(item.sender_role).toUpperCase() === "CUSTOMER" ? "is-own-message" : "is-team-message"}
                aria-label={String(item.sender_role).toUpperCase() === "CUSTOMER" ? "Message from you" : "Message from the project team"}
              >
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
        <button
          type="button"
          disabled={busy}
          className="customer-secondary-button"
          onClick={() => setRevisionDialogOpen(true)}
        >
          Request revision
        </button>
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
          <fieldset className="customer-order-rating-stars">
            <legend>Choose a rating</legend>
            <div>
              {[1, 2, 3, 4, 5].map((score) => (
                <motion.label
                  key={score}
                  title={`${score} out of 5 stars`}
                  whileHover={reducedMotion ? undefined : { scale: 1.08 }}
                  whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                >
                  <input
                    type="radio"
                    name="rating"
                    value={score}
                    checked={ratingValue === score}
                    required
                    aria-label={`${score} out of 5 stars`}
                    onChange={() => setRatingValue(score)}
                  />
                  <Star
                    aria-hidden="true"
                    fill={ratingValue >= score ? "currentColor" : "none"}
                  />
                </motion.label>
              ))}
            </div>
            <small aria-live="polite">
              {ratingValue > 0
                ? `${ratingValue} out of 5 selected`
                : "Select a star rating"}
            </small>
          </fieldset>
          <Textarea label="Comment" name="comment" defaultValue={text(rating?.comment, "")} />
          <button type="submit" disabled={busy || ratingValue < 1} className="customer-primary-button">
            Submit rating
          </button>
        </form>
      )}
      <Dialog
        open={revisionDialogOpen}
        onClose={() => {
          setRevisionDialogOpen(false);
          setRevisionMessage("");
        }}
        title="Request an order revision"
      >
        <form
          className="customer-form-grid"
          onSubmit={async (event) => {
            event.preventDefault();
            const result = await runAction({
              action: "revision",
              orderId: order.id,
              message: revisionMessage,
            });
            if (result) {
              setRevisionDialogOpen(false);
              setRevisionMessage("");
            }
          }}
        >
          <Textarea
            label="What would you like changed?"
            name="revision"
            value={revisionMessage}
            onChange={(event) => setRevisionMessage(event.currentTarget.value)}
            maxLength={4000}
            required
          />
          <button
            type="submit"
            disabled={busy || !revisionMessage.trim()}
            className="customer-primary-button"
          >
            Submit revision request
          </button>
        </form>
      </Dialog>
    </div>
  );
}

function normalizeRating(value: unknown) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 5 ? parsed : 0;
}
