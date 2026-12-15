export type RecordValue = Record<string, unknown>;

export type Product = {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  slug: string;
};

export type WorkspaceData = {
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
    maximumFractionDigits: 0,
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
