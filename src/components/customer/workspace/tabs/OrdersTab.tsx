"use client";

import React, { useEffect, useRef, useState } from "react";
import { ChevronRight, Download, FileText, LoaderCircle, MessageCircle, Package, SlidersHorizontal, Star } from "lucide-react";
import { motion } from "framer-motion";
import { Dialog } from "@/components/ui/Dialog";
import { date, money, shortId, text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { EmptyState, Panel, Textarea } from "../shared";
import { useMotionSafe } from "@/lib/use-motion-safe";

export function Orders({
  data,
  selectedOrderId,
  setSelectedOrderId,
  detailRevision,
  busy,
  runAction,
  hasMoreOrders,
  loadMoreOrders,
}: {
  data: WorkspaceData;
  selectedOrderId?: string;
  setSelectedOrderId: (id: string) => void;
  detailRevision: number;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
  hasMoreOrders: boolean;
  loadMoreOrders: () => Promise<void>;
}) {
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
  } | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const selectedOrder = data.orders.find(
    (order) => String(order.id) === selectedOrderId
  );

  useEffect(() => {
    if (!selectedOrderId) {
      setOrderDetails(null);
      setDetailsLoading(false);
      setDetailsError(null);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setOrderDetails(null);
    setDetailsLoading(true);
    setDetailsError(null);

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
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load this order's details.");
        }
        if (active) {
          setOrderDetails({
            orderId: selectedOrderId,
            orderHistory: payload.orderHistory ?? [],
            orderMessages: payload.orderMessages ?? [],
            orderFiles: payload.orderFiles ?? [],
            orderRatings: payload.orderRatings ?? [],
          });
        }
      })
      .catch((error: unknown) => {
        if (active && !controller.signal.aborted) {
          setDetailsError(
            error instanceof Error
              ? error.message
              : "Could not load this order's details."
          );
        }
      })
      .finally(() => {
        if (active) setDetailsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [selectedOrderId, detailRequestVersion, detailRevision]);

  const visibleOrders = data.orders
    .filter((order) => {
      const matchesQuery =
        `${order.service_type ?? ""} ${order.id ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase());
      const matchesStatus =
        statusFilter === "ALL" ||
        String(order.status).toUpperCase() === statusFilter;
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
              placeholder="Service or order ID"
            />
          </label>
          <label className="customer-field customer-order-filter-option">
            <span>Status</span>
            <select value={statusFilter} onChange={(event) => {
              setStatusFilter(event.target.value);
              setPage(1);
            }}>
              <option value="ALL">All statuses</option>
              {Array.from(new Set(data.orders.map((order) => String(order.status).toUpperCase()))).map((status) => (
                <option key={status} value={status}>{status.replaceAll("_", " ")}</option>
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
                {Array.from(new Set(data.orders.map((order) => String(order.status).toUpperCase()))).map((status) => (
                  <option key={status} value={status}>{status.replaceAll("_", " ")}</option>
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
              <small className="customer-transaction-status" data-status={String(order.status).toLowerCase()}>
                {text(order.status)}
              </small>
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
                await loadMoreOrders();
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
              busy={busy}
              runAction={runAction}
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
  const [revisionDialogOpen, setRevisionDialogOpen] = useState(false);
  const [revisionMessage, setRevisionMessage] = useState("");
  const [ratingValue, setRatingValue] = useState(
    normalizeRating(rating?.rating)
  );
  const messageListRef = useRef<HTMLDivElement>(null);
  const { reducedMotion } = useMotionSafe();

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
