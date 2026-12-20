"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import { useToast } from "@/components/ui/ToastProvider";
import { Skeleton } from "@/components/ui/Skeleton";
import {
  Bell,
  X,
} from "lucide-react";
import { CustomerProjectsPanel } from "@/components/customer/CustomerProjectsPanel";
import {
  isCustomerWorkspaceTab,
  type CustomerWorkspaceTab,
} from "@/lib/customer/navigation";
import { FormMessage } from "./workspace/FormMessage";
import { date, formatCustomerName, text } from "./workspace/workspace-model";
import type {
  WorkspaceData,
  WorkspaceOrderFilters,
} from "./workspace/workspace-model";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";
import { useCustomerFinancialRealtime } from "@/lib/realtime/customerFinancialRealtime";

const Dashboard = dynamic(
  () => import("./workspace/tabs/DashboardTab").then((module) => module.Dashboard),
  { loading: () => <CustomerTabSkeleton /> }
);
const Wallet = dynamic(
  () => import("./workspace/tabs/WalletTab").then((module) => module.Wallet),
  { loading: () => <CustomerTabSkeleton /> }
);
const NewOrder = dynamic(
  () => import("./workspace/tabs/NewOrderTab").then((module) => module.NewOrder),
  { loading: () => <CustomerTabSkeleton /> }
);
const Orders = dynamic(
  () => import("./workspace/tabs/OrdersTab").then((module) => module.Orders),
  { loading: () => <CustomerTabSkeleton /> }
);
const Invoices = dynamic(
  () => import("./workspace/tabs/InvoicesTab").then((module) => module.Invoices),
  { loading: () => <CustomerTabSkeleton /> }
);
const Profile = dynamic(
  () => import("./workspace/tabs/ProfileTab").then((module) => module.Profile),
  { loading: () => <CustomerTabSkeleton /> }
);
const SettingsPanel = dynamic(
  () => import("./workspace/tabs/SettingsTab").then((module) => module.SettingsPanel),
  { loading: () => <CustomerTabSkeleton /> }
);
const Support = dynamic(
  () => import("./workspace/tabs/SupportTab").then((module) => module.Support),
  { loading: () => <CustomerTabSkeleton /> }
);
const Feedback = dynamic(
  () => import("./workspace/tabs/FeedbackTab").then((module) => module.Feedback),
  { loading: () => <CustomerTabSkeleton /> }
);
const Notifications = dynamic(
  () =>
    import("./workspace/tabs/NotificationsTab").then(
      (module) => module.Notifications
    ),
  { loading: () => <CustomerTabSkeleton /> }
);

function CustomerTabSkeleton() {
  return (
    <div className="customer-tab-skeleton" role="status" aria-busy="true">
      <span className="sr-only">Loading workspace tab</span>
      <Skeleton className="h-28 w-full rounded-nexora-card" />
      <div>
        <Skeleton className="h-36 w-full rounded-nexora-card" />
        <Skeleton className="h-36 w-full rounded-nexora-card" />
      </div>
    </div>
  );
}

declare global {
  interface WindowEventMap {
    "nexora:open-tab": CustomEvent<CustomerWorkspaceTab>;
    "nexora:active-tab": CustomEvent<CustomerWorkspaceTab>;
  }
}





export function CustomerWorkspaceClient({
  initialData,
  email,
  fullName,
  upiId,
  initialTab,
}: {
  initialData: WorkspaceData;
  email: string;
  fullName: string;
  upiId: string;
  initialTab: CustomerWorkspaceTab;
}) {
  const { reducedMotion } = useMotionSafe();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] =
    useState<CustomerWorkspaceTab>(initialTab);
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);
  const [orderDetailsRevision, setOrderDetailsRevision] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [messageIsError, setMessageIsError] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState(
    initialData.products[0]?.id ?? ""
  );
  const [serviceType, setServiceType] = useState(
    initialData.products[0]?.slug ?? "website-creation"
  );
  const [serviceDetails, setServiceDetails] = useState<Record<string, string>>({});
  const orderAttemptRef = useRef<{ fingerprint: string; key: string } | null>(null);
  const [quantity, setQuantity] = useState<number | "">("");
  const [requirementFiles, setRequirementFiles] = useState<File[]>([]);
  const [requirementUploadProgress, setRequirementUploadProgress] = useState(0);
  const [selectedOrderId, setSelectedOrderId] = useState(
    initialData.orders[0]?.id as string | undefined
  );
  const [depositAmount, setDepositAmount] = useState("");
  const [upiQrCode, setUpiQrCode] = useState<string | null>(null);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const sectionRequestVersions = useRef({ orders: 0, invoices: 0 });

  useCustomerFinancialRealtime(initialData.customerId, {
    onWalletBalanceChange: (balanceCents) => {
      setData((current) => ({
        ...current,
        wallet: { ...current.wallet, balance_cents: balanceCents },
      }));
    },
    onOrderStatusChange: (orderId, status) => {
      setData((current) => {
        const existingOrder = current.orders.find(
          (order) => String(order.id) === orderId
        );
        const activeStatuses = new Set([
          "PENDING",
          "PAID",
          "IN_PROGRESS",
          "PROCESSING",
        ]);
        const wasActive = activeStatuses.has(
          String(existingOrder?.status ?? "").toUpperCase()
        );
        const isActive = activeStatuses.has(status.toUpperCase());
        const activeOrderCount =
          current.dashboardSummary?.activeOrders ??
          current.orders.filter((order) =>
            activeStatuses.has(String(order.status ?? "").toUpperCase())
          ).length;
        return {
          ...current,
          orders: current.orders.map((order) =>
            String(order.id) === orderId ? { ...order, status } : order
          ),
          dashboardSummary: {
            ...current.dashboardSummary,
            activeOrders: Math.max(
              0,
              activeOrderCount +
                (existingOrder
                  ? Number(isActive) - Number(wasActive)
                  : 0)
            ),
          },
        };
      });
    },
  });

  const refreshWorkspaceSection = useCallback(
    async (
      tab: CustomerWorkspaceTab,
      options: {
        page?: number;
        append?: boolean;
        filters?: WorkspaceOrderFilters | { query: string };
      } = {}
    ) => {
      const sectionByTab: Partial<Record<CustomerWorkspaceTab, string>> = {
        dashboard: "dashboard",
        wallet: "wallet",
        "new-order": "new-order",
        orders: "orders",
        invoices: "invoices",
        profile: "profile",
        settings: "settings",
      };
      const section = sectionByTab[tab];
      if (!section) return;
      const pageKey =
        tab === "wallet"
          ? "transactions"
          : tab === "orders" || tab === "invoices"
            ? tab
            : null;
      const page = options.page ?? 1;
      const requestVersion =
        tab === "orders" || tab === "invoices"
          ? ++sectionRequestVersions.current[tab]
          : null;
      const query = new URLSearchParams({ section });
      if (pageKey) query.set("page", String(page));
      if (options.filters?.query.trim()) {
        query.set("q", options.filters.query.trim());
      }
      if (tab === "orders" && options.filters && "status" in options.filters) {
        query.set("status", options.filters.status);
        query.set("sort", options.filters.sortOrder);
      }

      const response = await fetch(
        `/api/portals/customer/workspace?${query.toString()}`,
        { cache: "no-store" }
      );
      const payload = (await response.json()) as
        | (Partial<WorkspaceData> & { error?: string })
        | null;
      if (!response.ok || !payload || typeof payload !== "object") {
        throw new Error(payload?.error ?? "Could not refresh workspace data.");
      }
      const currentRequestVersion =
        tab === "orders"
          ? sectionRequestVersions.current.orders
          : tab === "invoices"
            ? sectionRequestVersions.current.invoices
            : null;
      if (
        requestVersion !== null &&
        requestVersion !== currentRequestVersion
      ) {
        return;
      }
      setData((current) => {
        const mergedData: WorkspaceData = {
          ...current,
          ...payload,
          pagination: payload.pagination
            ? { ...current.pagination, ...payload.pagination }
            : current.pagination,
        };
        if (options.append && pageKey) {
          const currentRows = current[pageKey];
          const incomingRows = payload[pageKey] ?? [];
          const currentIds = new Set(
            currentRows.map((row) => String(row.id))
          );
          mergedData[pageKey] = [
            ...currentRows,
            ...incomingRows.filter(
              (row) => !currentIds.has(String(row.id))
            ),
          ];
        }
        return mergedData;
      });
      const refreshedOrders = payload.orders;
      if (tab === "orders" && !options.append && refreshedOrders?.length) {
        const refreshedOrderIds = new Set(
          refreshedOrders.map((order) => String(order.id))
        );
        const firstOrderId = String(refreshedOrders[0]?.id);
        setSelectedOrderId((current) =>
          current && refreshedOrderIds.has(current) ? current : firstOrderId
        );
      }
    },
    []
  );

  const refreshOrders = useCallback(
    async (filters: WorkspaceOrderFilters) => {
      try {
        await refreshWorkspaceSection("orders", { filters });
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : "Could not load orders.",
          "error"
        );
      }
    },
    [refreshWorkspaceSection, showToast]
  );
  const refreshInvoices = useCallback(
    async (query: string) => {
      try {
        await refreshWorkspaceSection("invoices", { filters: { query } });
      } catch (error) {
        showToast(
          error instanceof Error ? error.message : "Could not load invoices.",
          "error"
        );
      }
    },
    [refreshWorkspaceSection, showToast]
  );

  async function loadMoreWorkspaceSection(
    tab: "wallet" | "orders" | "invoices",
    filters?: WorkspaceOrderFilters | { query: string }
  ) {
    const pageKey = tab === "wallet" ? "transactions" : tab;
    const pageInfo = data.pagination?.[pageKey];
    if (!pageInfo?.hasMore) return;
    try {
      await refreshWorkspaceSection(tab, {
        page: pageInfo.page + 1,
        append: true,
        filters,
      });
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not load older records.",
        "error"
      );
    }
  }

  const selectTab = useCallback((tab: CustomerWorkspaceTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", tab);
    window.history.pushState(
      { ...(window.history.state ?? {}), customerTab: tab },
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
    window.dispatchEvent(
      new CustomEvent<CustomerWorkspaceTab>("nexora:active-tab", {
        detail: tab,
      })
    );
    void refreshWorkspaceSection(tab).catch((error: unknown) => {
      showToast(
        error instanceof Error ? error.message : "Could not refresh workspace data.",
        "error"
      );
    });
  }, [refreshWorkspaceSection, showToast]);

  useEffect(() => {
    const openNotifications = () => setNotificationOpen(true);
    const openTab = (event: CustomEvent<CustomerWorkspaceTab>) =>
      isCustomerWorkspaceTab(event.detail) && selectTab(event.detail);
    if (initialTab !== "dashboard") {
      void refreshWorkspaceSection(initialTab).catch((error: unknown) => {
        showToast(
          error instanceof Error
            ? error.message
            : "Could not refresh workspace data.",
          "error"
        );
      });
    }
    const syncTabFromUrl = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      const nextTab =
        tab && isCustomerWorkspaceTab(tab) ? tab : "dashboard";
      setActiveTab(nextTab);
      void refreshWorkspaceSection(nextTab).catch((error: unknown) => {
        showToast(
          error instanceof Error
            ? error.message
            : "Could not refresh workspace data.",
          "error"
        );
      });
    };
    window.addEventListener("nexora:open-notifications", openNotifications);
    window.addEventListener("nexora:open-tab", openTab);
    window.addEventListener("popstate", syncTabFromUrl);
    return () => {
      window.removeEventListener("nexora:open-notifications", openNotifications);
      window.removeEventListener("nexora:open-tab", openTab);
      window.removeEventListener("popstate", syncTabFromUrl);
    };
  }, [initialTab, refreshWorkspaceSection, selectTab, showToast]);

  const selectedProduct = useMemo(
    () =>
      data.products.find((product) => product.id === selectedProductId),
    [data.products, selectedProductId]
  );
  const orderTotal = Math.max(
    (selectedProduct?.price_cents ?? 0) * Number(quantity || 1),
    0
  );
  const unreadNotifications =
    data.dashboardSummary?.unreadNotifications ??
    data.notifications.filter((notification) => !notification.is_read).length;
  const displayName = formatCustomerName(fullName || email.split("@")[0]);
  const pageHeaders: Record<
    CustomerWorkspaceTab,
    { title: string; description: string }
  > = {
    dashboard: {
      title: `Welcome back, ${displayName}`,
      description:
        "Your orders, finances, files, and support—organized in one private operating space.",
    },
    wallet: {
      title: "Wallet",
      description: "Review your balance, top-ups, and recent wallet activity.",
    },
    "new-order": {
      title: "Create a new order",
      description: "Choose a service and tell us what you need.",
    },
    orders: {
      title: "Your orders",
      description: "Track order status, project updates, and delivered files.",
    },
    projects: {
      title: "Your projects",
      description: "Follow project progress and access approved deliverables.",
    },
    invoices: {
      title: "Purchase history",
      description: "Review your invoices and completed purchases.",
    },
    profile: {
      title: "Your profile",
      description: "Manage the customer details used in your workspace.",
    },
    settings: {
      title: "Workspace settings",
      description: "Choose how your account and notifications work.",
    },
    notifications: {
      title: "Notifications",
      description: "Review order, payment, project, and account updates.",
    },
    support: {
      title: "Support",
      description: "Get help from the Black Market Digital Studio team.",
    },
    feedback: {
      title: "Share feedback",
      description: "Tell us how we can improve your experience.",
    },
  };

  useEffect(() => {
    let active = true;
    const amount = Number(depositAmount);
    if (!upiId || !Number.isFinite(amount) || amount <= 0) {
      setUpiQrCode(null);
      return;
    }
    const upiUrl =
      `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
        "Black Market Digital Studio"
      )}&am=${amount.toFixed(2)}&cu=INR`;
    void import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(upiUrl, {
          margin: 2,
          width: 220,
          color: { dark: "#050505", light: "#FFFFFF" },
        })
      )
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

  async function runAction(
    payload: Record<string, unknown>,
    successMessage = "Your changes were saved."
  ) {
    const action = payload.action;
    const isNotificationAction =
      action === "notification-read" ||
      action === "notifications-read-all" ||
      action === "notification-delete";
    const previousNotifications = data.notifications;
    const previousUnreadCount =
      data.dashboardSummary?.unreadNotifications ??
      previousNotifications.filter((notification) => !notification.is_read).length;
    const previousSummary = data.dashboardSummary;
    if (action === "notification-read") {
      const notification = previousNotifications.find(
        (item) => String(item.id) === String(payload.notificationId)
      );
      setData((current) => ({
        ...current,
        notifications: current.notifications.map((notification) =>
          String(notification.id) === String(payload.notificationId)
            ? { ...notification, is_read: true }
            : notification
        ),
        dashboardSummary: {
          ...current.dashboardSummary,
          unreadNotifications:
            notification && !notification.is_read
              ? Math.max(previousUnreadCount - 1, 0)
              : previousUnreadCount,
        },
      }));
    } else if (action === "notifications-read-all") {
      setData((current) => ({
        ...current,
        notifications: current.notifications.map((notification) => ({
          ...notification,
          is_read: true,
        })),
        dashboardSummary: {
          ...current.dashboardSummary,
          unreadNotifications: 0,
        },
      }));
    } else if (action === "notification-delete") {
      const notification = previousNotifications.find(
        (item) => String(item.id) === String(payload.notificationId)
      );
      setData((current) => ({
        ...current,
        notifications: current.notifications.filter(
          (notification) =>
            String(notification.id) !== String(payload.notificationId)
        ),
        dashboardSummary: {
          ...current.dashboardSummary,
          unreadNotifications:
            notification && !notification.is_read
              ? Math.max(previousUnreadCount - 1, 0)
              : previousUnreadCount,
        },
      }));
    }
    setBusy(true);
    setMessage(null);
    setMessageIsError(false);
    let actionSucceeded = false;
    try {
      const response = await fetch("/api/portals/customer/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        const requestId = response.headers.get("x-request-id");
        const message = result.error ?? "Request failed.";
        throw new Error(
          requestId ? `${message} Reference: ${requestId}.` : message
        );
      }
      actionSucceeded = true;
      if (
        action === "message" ||
        action === "revision" ||
        action === "rating"
      ) {
        setOrderDetailsRevision((revision) => revision + 1);
      }
      setMessage(successMessage);
      showToast(successMessage, "success");
      try {
        await refreshWorkspaceSection(activeTab);
      } catch {
        setMessage("Your changes were saved, but the latest data could not be refreshed.");
        setMessageIsError(true);
        showToast("Your changes were saved, but the latest data could not be refreshed.", "error");
      }
      return result;
    } catch (error) {
      if (isNotificationAction && !actionSucceeded) {
        setData((current) => ({
          ...current,
          notifications: previousNotifications,
          dashboardSummary: previousSummary,
        }));
      }
      const errorMessage = error instanceof Error ? error.message : "Request failed.";
      setMessage(errorMessage);
      setMessageIsError(true);
      showToast(errorMessage, "error");
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function submitDeposit(formData: FormData) {
    setBusy(true);
    setMessage(null);
    setMessageIsError(false);
    try {
      const response = await fetch("/api/portals/customer/wallet/deposits", {
        method: "POST",
        body: formData,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Top-up submission failed.");
      setMessage(result.message ?? "Top-up submitted and is pending confirmation.");
      showToast(result.message ?? "Top-up submitted and is pending confirmation.", "success");
      try {
        await refreshWorkspaceSection("wallet");
      } catch {
        const refreshMessage =
          "Your top-up was submitted, but the latest wallet activity could not be refreshed.";
        setMessage(refreshMessage);
        setMessageIsError(true);
        showToast(refreshMessage, "error");
      }
      return result;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : "Top-up submission failed.";
      setMessage(errorMessage);
      setMessageIsError(true);
      showToast(errorMessage, "error");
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
    const isWorkerProject = [
      "website-creation",
      "exe-application",
      "ppt-making",
    ].includes(serviceType);
    const orderRequest = {
      action: "order",
      productId: selectedProductId,
      serviceType,
      serviceDetails: { ...serviceDetails, quantity: Number(quantity || 1) },
    };
    const fingerprint = JSON.stringify(orderRequest);
    const currentAttempt = orderAttemptRef.current;
    const attempt =
      currentAttempt?.fingerprint === fingerprint
        ? currentAttempt
        : { fingerprint, key: crypto.randomUUID() };
    orderAttemptRef.current = attempt;
    const result = await runAction(
      {
        ...orderRequest,
        idempotencyKey: attempt.key,
      },
      isWorkerProject
        ? "Order placed. Your verified project is waiting for a Super Admin to assign a Worker."
        : "Order placed successfully. Opening your orders."
    );
    if (result?.orderId) {
      orderAttemptRef.current = null;
      if (requirementFiles.length) {
        setRequirementUploadProgress(0);
        for (let index = 0; index < requirementFiles.length; index += 1) {
          const file = requirementFiles[index];
          const uploaded = await new Promise<boolean>((resolve) => {
            const xhr = new XMLHttpRequest();
            const form = new FormData();
            form.append("file", file);
            xhr.upload.addEventListener("progress", (progressEvent) => {
              if (!progressEvent.lengthComputable) return;
              const fileProgress = progressEvent.loaded / progressEvent.total;
              setRequirementUploadProgress(
                Math.round(((index + fileProgress) / requirementFiles.length) * 100)
              );
            });
            xhr.addEventListener("load", () => resolve(xhr.status >= 200 && xhr.status < 300));
            xhr.addEventListener("error", () => resolve(false));
            xhr.addEventListener("abort", () => resolve(false));
            xhr.open(
              "POST",
              `/api/portals/customer/orders/${encodeURIComponent(result.orderId)}/files`
            );
            xhr.send(form);
          });
          if (!uploaded) {
            showToast(`The order was created, but ${file.name} could not be uploaded.`, "error");
          }
        }
        setRequirementFiles([]);
        setRequirementUploadProgress(100);
      }
      setSelectedOrderId(result.orderId);
      selectTab("orders");
    }
  }

  const panelMotion = reducedMotion
    ? {}
    : {
        initial: { opacity: 0, y: 18 },
        animate: { opacity: 1, y: 0 },
        exit: { opacity: 0, y: -10 },
        transition: {
          duration: MOTION_TOKENS.duration.standard,
          ease: MOTION_TOKENS.easing.standard,
        },
      };

  return (
    <div className="customer-workspace">
      <div className="customer-workspace-heading">
        <div>
          <p className="customer-eyebrow">Client workspace</p>
          <h1 className={activeTab === "dashboard" ? "is-dashboard-heading" : "is-compact-heading"}>
            {pageHeaders[activeTab].title}
          </h1>
          <p>{pageHeaders[activeTab].description}</p>
        </div>

        <div className="customer-workspace-heading-actions">
          {activeTab !== "dashboard" && activeTab !== "new-order" && (
            <button
              type="button"
              className="customer-primary-button"
              onClick={() => selectTab("new-order")}
            >
              Create an order
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              className="customer-notification-trigger"
              onClick={() => setNotificationOpen((open) => !open)}
              aria-expanded={notificationOpen}
              aria-controls="customer-notification-popover"
              aria-label={`${unreadNotifications} unread notifications`}
              title={`${unreadNotifications} unread notifications`}
            >
              <Bell className="h-4 w-4" />
              <span>{unreadNotifications} unread</span>
              {unreadNotifications > 0 && (
                <span className="customer-notification-dot" />
              )}
            </button>
            <AnimatePresence initial={false}>
            {notificationOpen && (
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reducedMotion ? undefined : { opacity: 0, y: 8, scale: 0.98 }}
                transition={{
                  duration: reducedMotion
                    ? MOTION_TOKENS.duration.instant
                    : MOTION_TOKENS.duration.micro,
                  ease: MOTION_TOKENS.easing.standard,
                }}
                className="customer-notification-popover"
                id="customer-notification-popover"
                role="region"
                aria-label="Notifications"
              >
                <div className="customer-popover-header">
                  <div>
                    <p>Notifications</p>
                    <span>{unreadNotifications} unread updates</span>
                  </div>
                  {unreadNotifications > 0 && (
                    <button
                      type="button"
                      disabled={busy}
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
                        disabled={busy}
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
                        disabled={busy}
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
      </div>

      <FormMessage message={message} isError={messageIsError} />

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
                selectTab("new-order");
              }}
              onOpenTab={selectTab}
              onOpenOrder={(orderId) => {
                setSelectedOrderId(orderId);
                selectTab("orders");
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
              hasMoreTransactions={
                data.pagination?.transactions?.hasMore ?? false
              }
              loadMoreTransactions={() =>
                loadMoreWorkspaceSection("wallet")
              }
            />
          )}

          {activeTab === "new-order" && (
            <NewOrder
              data={data}
              busy={busy}
              upiId={upiId}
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
              requirementFiles={requirementFiles}
              setRequirementFiles={setRequirementFiles}
              requirementUploadProgress={requirementUploadProgress}
            />
          )}

          {activeTab === "orders" && (
            <Orders
              data={data}
              selectedOrderId={selectedOrderId}
              setSelectedOrderId={setSelectedOrderId}
              detailRevision={orderDetailsRevision}
              busy={busy}
              runAction={runAction}
              hasMoreOrders={data.pagination?.orders?.hasMore ?? false}
              loadMoreOrders={(filters) =>
                loadMoreWorkspaceSection("orders", filters)
              }
              onFiltersChange={refreshOrders}
              onRetryOrder={(order) => {
                const product = data.products.find(
                  (item) => item.slug === String(order.service_type)
                );
                if (product) {
                  setSelectedProductId(product.id);
                  setServiceType(product.slug);
                }
                setServiceDetails({});
                setQuantity("");
                selectTab("new-order");
              }}
              onContactSupport={() => selectTab("support")}
            />
          )}

          {activeTab === "projects" && <CustomerProjectsPanel />}

          {activeTab === "invoices" && (
            <Invoices
              data={data}
              hasMore={data.pagination?.invoices?.hasMore ?? false}
              loadMore={(query) =>
                loadMoreWorkspaceSection("invoices", { query })
              }
              onSearchChange={refreshInvoices}
            />
          )}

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
          {activeTab === "notifications" && (
            <Notifications
              data={data}
              busy={busy}
              runAction={runAction}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
