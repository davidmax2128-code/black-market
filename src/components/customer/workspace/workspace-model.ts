export type RecordValue = Record<string, unknown>;

export type Product = {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  slug: string;
};

export type DashboardSummary = {
  totalOrders: number;
  activeOrders: number;
  activeProjects: number;
  completedProjects: number;
  unreadNotifications: number;
  productCount: number;
};

export type CustomerStatusKind =
  | "pending"
  | "processing"
  | "paid"
  | "completed"
  | "failed"
  | "cancelled"
  | "refunded"
  | "unknown";

const customerStatusLabels: Record<Exclude<CustomerStatusKind, "unknown">, string> = {
  pending: "Pending",
  processing: "Processing",
  paid: "Paid",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
  refunded: "Refunded",
};

function normalizeCustomerStatus(value: unknown) {
  return String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

export function getCustomerStatusPresentation(value: unknown) {
  const status = normalizeCustomerStatus(value);
  const kind: CustomerStatusKind =
    ["PENDING", "ISSUED", "CREATED", "AUTHORIZED"].includes(status)
      ? "pending"
      : ["IN_PROGRESS", "PROCESSING", "IN_REVIEW", "UNDER_REVIEW"].includes(status)
        ? "processing"
        : ["PAID", "CAPTURED"].includes(status)
          ? "paid"
          : ["COMPLETED", "DELIVERED", "CLOSED"].includes(status)
            ? "completed"
            : ["FAILED", "REJECTED"].includes(status)
              ? "failed"
              : ["CANCELLED", "CANCELED", "VOID"].includes(status)
                ? "cancelled"
                : status === "REFUNDED"
                  ? "refunded"
                  : "unknown";
  const fallbackLabel = status
    ? status
        .toLowerCase()
        .split("_")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
    : "Unknown";
  return {
    kind,
    label:
      kind === "unknown"
        ? fallbackLabel
        : customerStatusLabels[kind],
  };
}

export function getCustomerOrderStatus(order: RecordValue) {
  const orderStatus = normalizeCustomerStatus(order.status);
  const paymentStatus = normalizeCustomerStatus(order.payment_status);
  if (["CANCELLED", "CANCELED"].includes(orderStatus)) return "CANCELLED";
  if (orderStatus === "REFUNDED" || paymentStatus === "REFUNDED") {
    return "REFUNDED";
  }
  if (["COMPLETED", "DELIVERED", "CLOSED"].includes(orderStatus)) {
    return "COMPLETED";
  }
  if (["IN_PROGRESS", "PROCESSING"].includes(orderStatus)) {
    return "PROCESSING";
  }
  if (["FAILED", "REJECTED"].includes(orderStatus) || paymentStatus === "FAILED") {
    return "FAILED";
  }
  if (["PAID", "CAPTURED"].includes(orderStatus) || paymentStatus === "CAPTURED") {
    return "PAID";
  }
  return orderStatus || paymentStatus || "PENDING";
}

export function getCustomerInvoiceStatus(invoice: RecordValue) {
  const invoiceStatus = normalizeCustomerStatus(invoice.status);
  const paymentStatus = normalizeCustomerStatus(invoice.payment_status);
  if (invoiceStatus === "REFUNDED" || paymentStatus === "REFUNDED") {
    return "REFUNDED";
  }
  if (invoiceStatus === "VOID") return "CANCELLED";
  if (paymentStatus === "FAILED") return "FAILED";
  if (invoiceStatus === "PAID" || paymentStatus === "CAPTURED") return "PAID";
  return invoiceStatus || paymentStatus || "PENDING";
}

export type CustomerOrderTimelineStage =
  | "submitted"
  | "reviewed"
  | "assigned"
  | "started"
  | "progress"
  | "review"
  | "completed"
  | "delivered";

const timelineStageLabels: Record<CustomerOrderTimelineStage, string> = {
  submitted: "Order submitted",
  reviewed: "Order reviewed",
  assigned: "Worker assigned",
  started: "Work started",
  progress: "In progress",
  review: "Quality review",
  completed: "Completed",
  delivered: "Delivered",
};

export function getCustomerOrderTimeline(
  orderStatus: unknown,
  history: readonly RecordValue[] = []
) {
  const normalizedStatus = normalizeCustomerStatus(orderStatus);
  const historyStatuses = new Set(
    history.map((item) => normalizeCustomerStatus(item.status))
  );
  let activeIndex = 0;

  if (normalizedStatus === "PENDING" || historyStatuses.has("PENDING")) activeIndex = 0;
  if (historyStatuses.has("PAID") || normalizedStatus === "PAID") activeIndex = 1;
  if (
    historyStatuses.has("ASSIGNED") ||
    historyStatuses.has("WORKER_ASSIGNED")
  ) activeIndex = 2;
  if (
    historyStatuses.has("WORK_STARTED") ||
    historyStatuses.has("IN_PROGRESS")
  ) activeIndex = 3;
  if (
    historyStatuses.has("PROCESSING") ||
    historyStatuses.has("IN_PROGRESS")
  ) activeIndex = 4;
  if (
    historyStatuses.has("QUALITY_REVIEW") ||
    historyStatuses.has("IN_REVIEW")
  ) activeIndex = 5;
  if (
    ["COMPLETED", "DELIVERED", "CLOSED"].includes(normalizedStatus) ||
    historyStatuses.has("COMPLETED")
  ) activeIndex = 6;
  if (
    ["DELIVERED", "CLOSED"].includes(normalizedStatus) ||
    historyStatuses.has("DELIVERED")
  ) activeIndex = 7;

  const stages: CustomerOrderTimelineStage[] = [
    "submitted",
    "reviewed",
    "assigned",
    "started",
    "progress",
    "review",
    "completed",
    "delivered",
  ];

  return stages.map((stage, index) => ({
    key: stage,
    label: timelineStageLabels[stage],
    complete: index < activeIndex,
    current: index === activeIndex,
  }));
}

export type WorkspacePageInfo = {
  page: number;
  hasMore: boolean;
  total: number;
};

export type WorkspaceOrderFilters = {
  query: string;
  status: string;
  sortOrder: "newest" | "oldest";
};

export type WorkspaceData = {
  customerId: string;
  profile: RecordValue | null;
  wallet: { balance_cents: number };
  transactions: RecordValue[];
  orders: RecordValue[];
  invoices: RecordValue[];
  projects: RecordValue[];
  notifications: RecordValue[];
  products: Product[];
  activeSessions: RecordValue[];
  dashboardSummary?: Partial<DashboardSummary>;
  pagination?: Partial<
    Record<"transactions" | "orders" | "invoices", WorkspacePageInfo>
  >;
};

export function getCustomerDashboardMetrics(
  data: Pick<WorkspaceData, "orders" | "invoices" | "projects"> &
    Pick<WorkspaceData, "dashboardSummary">
) {
  const activeOrderStatuses = new Set([
    "PENDING",
    "PAID",
    "IN_PROGRESS",
    "PROCESSING",
  ]);
  const activeOrders = data.orders.filter((order) =>
    activeOrderStatuses.has(String(order.status ?? "").toUpperCase())
  ).length;
  const completedProjectStatuses = new Set([
    "APPROVED",
    "CLOSED",
    "COMPLETED",
    "DELIVERED",
  ]);
  const projectStatuses = data.projects.map((project) =>
    String(project.status ?? "").toUpperCase()
  );
  const invoicesByOrder = new Map<string, RecordValue[]>();
  for (const invoice of data.invoices) {
    const orderId = String(invoice.order_id ?? "");
    if (!orderId) continue;
    invoicesByOrder.set(orderId, [
      ...(invoicesByOrder.get(orderId) ?? []),
      invoice,
    ]);
  }

  const pendingPayments = new Map<string, number>();
  for (const invoice of data.invoices) {
    if (String(invoice.status ?? "").toUpperCase() !== "ISSUED") continue;
    const orderId = String(invoice.order_id ?? "");
    const id = String(invoice.id ?? orderId);
    if (!id) continue;
    pendingPayments.set(id, Number(invoice.amount_cents ?? 0));
  }
  for (const order of data.orders) {
    const orderId = String(order.id ?? "");
    if (
      !orderId ||
      String(order.status ?? "").toUpperCase() !== "PENDING" ||
      invoicesByOrder.has(orderId)
    ) {
      continue;
    }
    pendingPayments.set(`order:${orderId}`, Number(order.amount_cents ?? 0));
  }

  return {
    totalOrders: data.dashboardSummary?.totalOrders ?? data.orders.length,
    activeOrders: data.dashboardSummary?.activeOrders ?? activeOrders,
    activeProjects:
      data.dashboardSummary?.activeProjects ??
      projectStatuses.filter(
        (status) => status && !completedProjectStatuses.has(status)
      ).length,
    completedProjects:
      data.dashboardSummary?.completedProjects ??
      projectStatuses.filter((status) =>
        completedProjectStatuses.has(status)
      ).length,
    pendingPaymentCount: pendingPayments.size,
    pendingPaymentAmountCents: Array.from(pendingPayments.values()).reduce(
      (total, amount) =>
        total + (Number.isFinite(amount) ? Math.max(amount, 0) : 0),
      0
    ),
  };
}

export function formatCustomerName(name: string) {
  return name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toLocaleUpperCase() + part.slice(1).toLocaleLowerCase())
    .join(" ");
}

export function sparklinePoints(values: readonly number[]) {
  const cleanedValues = values.map((value) =>
    Number.isFinite(value) ? Math.max(value, 0) : 0
  );
  const plottedValues =
    cleanedValues.length === 0
      ? [0, 0]
      : cleanedValues.length === 1
        ? [cleanedValues[0], cleanedValues[0]]
        : cleanedValues;
  const maximum = Math.max(1, ...plottedValues);

  return plottedValues
    .map((value, index) => {
      const x = (index / (plottedValues.length - 1)) * 100;
      const y = 30 - (value / maximum) * 24;
      return `${x},${y}`;
    })
    .join(" ");
}

export type ReceiptFileInfo = Pick<File, "type" | "size">;

const acceptedReceiptTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export function getReceiptFileError(file: ReceiptFileInfo) {
  if (!acceptedReceiptTypes.has(file.type)) {
    return "Choose a JPEG, PNG, or WebP receipt image.";
  }
  if (file.size > 5 * 1024 * 1024) {
    return "Receipt images must be 5 MB or smaller.";
  }
  return null;
}

export function getTopupStepError(
  step: number,
  draft: {
    amount: string;
    utr: string;
    receipt: ReceiptFileInfo | null;
    consent: boolean;
  }
) {
  if (!Number.isFinite(Number(draft.amount)) || Number(draft.amount) < 1) {
    return "Enter an amount of at least ₹1 to continue.";
  }
  if (step >= 2 && (!draft.utr.trim() || !draft.receipt || !draft.consent)) {
    return "Add your UTR, receipt, and consent before continuing.";
  }
  if (step >= 2 && draft.receipt) {
    return getReceiptFileError(draft.receipt);
  }
  return null;
}

export function getMissingOrderRequirements(
  serviceType: string,
  details: Record<string, string>,
  quantity: number | ""
) {
  const requiredByService: Record<string, string[]> = {
    "website-creation": ["websiteName", "websitePurpose", "requirements"],
    "exe-application": [
      "applicationName",
      "applicationPurpose",
      "operatingSystem",
      "requirements",
    ],
    "ppt-making": ["topic", "slideCount", "presentationStyle", "requirements"],
  };
  const missing = (requiredByService[serviceType] ?? []).filter(
    (field) => !details[field]?.trim()
  );
  if (quantity === "" || quantity < 1) missing.push("quantity");
  return missing;
}

export function text(value: unknown, fallback = "—") {
  return typeof value === "string" && value.trim() ? value : fallback;
}

export function isRecordValue(value: unknown): value is RecordValue {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function aiReviewStatus(metadata: unknown): string | null {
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

export function money(cents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function date(value: unknown, includeTime = false) {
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

export function shortId(value: unknown) {
  const id = String(value ?? "");
  return id ? `#${id.slice(0, 8).toUpperCase()}` : "—";
}
