import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  isAllowedOrigin: vi.fn(),
  getClientMetadata: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
  storageFrom: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));
vi.mock("@/lib/auth/security-utils", () => ({
  getClientMetadata: mocks.getClientMetadata,
  isAllowedOrigin: mocks.isAllowedOrigin,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: mocks.from,
    rpc: mocks.rpc,
    storage: { from: mocks.storageFrom },
  }),
}));

import { POST as submitPayment } from "@/app/api/portals/customer/orders/[orderId]/payment-submissions/route";
import { POST as reviewPayment } from "@/app/api/portals/finance/order-payments/review/route";

const orderId = "22222222-2222-4222-8222-222222222222";
const submissionId = "44444444-4444-4444-8444-444444444444";
const receiptNumber = "NEX-PAY-ABC123DEF456";

function makeOrderLookup() {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({
      data: {
        id: orderId,
        customer_id: "customer-id",
        amount_cents: 50000,
        status: "PENDING",
      },
      error: null,
    })),
  };
  return query;
}

function makeCustomerRequest(form: FormData) {
  return new NextRequest(`https://app.example/api/portals/customer/orders/${orderId}/payment-submissions`, {
    method: "POST",
    headers: { Origin: "https://app.example" },
    body: form,
  });
}

describe("manual direct-order payment verification", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "customer-id", role: "CUSTOMER" },
    });
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.getClientMetadata.mockReturnValue({
      ipAddress: "127.0.0.1",
      userAgent: "vitest",
    });
    mocks.from.mockReturnValue(makeOrderLookup());
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.storageFrom.mockReturnValue({
      upload: mocks.upload,
      remove: mocks.remove,
    });
    mocks.rpc.mockResolvedValue({
      data: [{
        submission_id: submissionId,
        receipt_number: receiptNumber,
        amount_cents: 50000,
        submitted_at: "2026-12-20T10:00:00.000Z",
        status: "PENDING",
      }],
      error: null,
    });
  });

  it("submits a customer-owned payment reference and optional private screenshot", async () => {
    const form = new FormData();
    form.set("utrReference", "UPI 123456789012");
    form.set(
      "evidence",
      new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])], { type: "image/png" }),
      "payment.png"
    );

    const response = await submitPayment(makeCustomerRequest(form), {
      params: Promise.resolve({ orderId }),
    });
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.receipt).toMatchObject({
      id: submissionId,
      receiptNumber,
      orderId,
      amountCents: 50000,
      utrReference: "UPI 123456789012",
      status: "PENDING",
    });
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.rpc).toHaveBeenCalledWith("submit_manual_order_payment", {
      p_order_id: orderId,
      p_customer_id: "customer-id",
      p_utr_reference: "UPI 123456789012",
      p_evidence_path: expect.stringMatching(/^payment-evidence\/customer-id\//),
    });
  });

  it("rejects malformed references before writing payment or evidence", async () => {
    const form = new FormData();
    form.set("utrReference", "bad!");
    const response = await submitPayment(makeCustomerRequest(form), {
      params: Promise.resolve({ orderId }),
    });

    expect(response.status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("removes uploaded evidence when the unique reference is already used", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "23505", message: "Duplicate reference." },
    });
    const form = new FormData();
    form.set("utrReference", "UPI 123456789012");
    form.set(
      "evidence",
      new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])], { type: "image/png" }),
      "payment.png"
    );

    const response = await submitPayment(makeCustomerRequest(form), {
      params: Promise.resolve({ orderId }),
    });

    expect(response.status).toBe(409);
    expect(mocks.remove).toHaveBeenCalledWith([
      expect.stringMatching(/^payment-evidence\/customer-id\//),
    ]);
  });

  it("allows Finance to review and records the decision through the privileged RPC", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: true,
      context: { userId: "finance-id", role: "FINANCE" },
    });
    mocks.rpc.mockResolvedValueOnce({
      data: [{
        submission_id: submissionId,
        order_id: orderId,
        receipt_number: receiptNumber,
        status: "APPROVED",
      }],
      error: null,
    });

    const response = await reviewPayment(
      new Request("https://app.example/api/portals/finance/order-payments/review", {
        method: "POST",
        headers: {
          Origin: "https://app.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ submissionId, decision: "APPROVE" }),
      })
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("review_manual_order_payment", {
      p_submission_id: submissionId,
      p_decision: "APPROVE",
      p_actor_id: "finance-id",
      p_review_note: "",
      p_request_id: expect.any(String),
      p_ip_address: "127.0.0.1",
      p_user_agent: "vitest",
    });
  });

  it("does not review a payment when Finance authorization is denied", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: false,
      message: "Finance access required.",
      code: "FORBIDDEN",
      status: 403,
    });

    const response = await reviewPayment(
      new Request("https://app.example/api/portals/finance/order-payments/review", {
        method: "POST",
        headers: {
          Origin: "https://app.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ submissionId, decision: "APPROVE" }),
      })
    );

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
