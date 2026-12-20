import { describe, expect, it } from "vitest";
import {
  formatCustomerName,
  getCustomerDashboardMetrics,
  getCustomerInvoiceStatus,
  getCustomerOrderStatus,
  getCustomerStatusPresentation,
  getCustomerOrderTimeline,
  getMissingOrderRequirements,
  getReceiptFileError,
  getTopupStepError,
  money,
  sparklinePoints,
} from "@/components/customer/workspace/workspace-model";

describe("customer workspace form helpers", () => {
  it("counts projects and outstanding payments from customer-owned records", () => {
    expect(
      getCustomerDashboardMetrics({
        orders: [
          { id: "pending-order", status: "PENDING", amount_cents: 5000 },
          { id: "invoiced-order", status: "PENDING", amount_cents: 9000 },
          { id: "paid-order", status: "PAID", amount_cents: 12000 },
        ],
        invoices: [
          {
            id: "invoice-1",
            order_id: "invoiced-order",
            status: "ISSUED",
            amount_cents: 8500,
          },
          {
            id: "invoice-2",
            order_id: "paid-order",
            status: "PAID",
            amount_cents: 12000,
          },
        ],
        projects: [
          { id: "active", status: "IN_PROGRESS" },
          { id: "complete", status: "COMPLETED" },
          { id: "approved", status: "APPROVED" },
        ],
      })
    ).toEqual({
      totalOrders: 3,
      activeOrders: 3,
      activeProjects: 1,
      completedProjects: 2,
      pendingPaymentCount: 2,
      pendingPaymentAmountCents: 13500,
    });

  });

  it("uses dashboard summary counts and formats Indian rupees to two decimals", () => {
    expect(
      getCustomerDashboardMetrics({
        orders: [{ id: "recent-order", status: "PENDING" }],
        invoices: [],
        projects: [],
        dashboardSummary: {
          totalOrders: 42,
          activeOrders: 7,
          activeProjects: 3,
          completedProjects: 9,
        },
      })
    ).toMatchObject({
      totalOrders: 42,
      activeOrders: 7,
      activeProjects: 3,
      completedProjects: 9,
    });
    expect(money(12500000)).toBe("₹1,25,000.00");
  });

  it("normalizes order and payment states into explicit customer labels", () => {
    expect(
      getCustomerOrderStatus({
        status: "PENDING",
        payment_status: "FAILED",
      })
    ).toBe("FAILED");
    expect(getCustomerOrderStatus({ status: "IN_PROGRESS" })).toBe("PROCESSING");
    expect(
      getCustomerInvoiceStatus({ status: "ISSUED", payment_status: "FAILED" })
    ).toBe("FAILED");
    expect(getCustomerStatusPresentation("REFUNDED")).toEqual({
      kind: "refunded",
      label: "Refunded",
    });
  });

  it("formats customer names and email-based fallbacks for the dashboard greeting", () => {
    expect(formatCustomerName("  jane DOE-smith ")).toBe("Jane Doe Smith");
    expect(formatCustomerName("jane.doe_42")).toBe("Jane Doe 42");
  });

  it("creates stable sparkline coordinates for empty and irregular trends", () => {
    expect(sparklinePoints([])).toBe("0,30 100,30");
    expect(sparklinePoints([10, 20, 10])).toBe("0,18 50,6 100,18");
    expect(sparklinePoints([Number.NaN, -4])).toBe("0,30 100,30");
  });

  it("accepts supported receipt images at the size limit", () => {
    expect(
      getReceiptFileError({ type: "image/png", size: 5 * 1024 * 1024 })
    ).toBeNull();
    expect(
      getReceiptFileError({ type: "image/svg+xml", size: 100 })
    ).toContain("JPEG, PNG, or WebP");
    expect(
      getReceiptFileError({ type: "image/jpeg", size: 5 * 1024 * 1024 + 1 })
    ).toContain("5 MB");
  });

  it("requires amount first, then UTR, receipt, and consent", () => {
    expect(
      getTopupStepError(1, {
        amount: "0",
        utr: "",
        receipt: null,
        consent: false,
      })
    ).toContain("at least ₹1");
    expect(
      getTopupStepError(2, {
        amount: "100",
        utr: "123456",
        receipt: { type: "image/jpeg", size: 1024 },
        consent: false,
      })
    ).toContain("consent");
    expect(
      getTopupStepError(2, {
        amount: "100",
        utr: "123456",
        receipt: { type: "image/jpeg", size: 1024 },
        consent: true,
      })
    ).toBeNull();
  });

  it("requires the selected service's details and a positive quantity", () => {
    expect(
      getMissingOrderRequirements(
        "website-creation",
        { websiteName: "Store" },
        ""
      )
    ).toEqual(["websitePurpose", "requirements", "quantity"]);
    expect(
      getMissingOrderRequirements(
        "website-creation",
        {
          websiteName: "Store",
          websitePurpose: "Sell products",
          requirements: "Catalog",
        },
        1
      )
    ).toEqual([]);
  });

  it("maps real order statuses into the customer delivery timeline", () => {
    const timeline = getCustomerOrderTimeline("COMPLETED", [
      { status: "PENDING" },
      { status: "PAID" },
      { status: "IN_PROGRESS" },
      { status: "COMPLETED" },
    ]);
    expect(timeline).toHaveLength(8);
    expect(timeline[0]).toMatchObject({ key: "submitted", complete: true, current: false });
    expect(timeline[6]).toMatchObject({ key: "completed", complete: false, current: true });
    expect(timeline[7]).toMatchObject({ key: "delivered", complete: false, current: false });
  });
});
