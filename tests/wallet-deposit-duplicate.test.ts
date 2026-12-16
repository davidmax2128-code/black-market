import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/portals/customer/wallet/deposits/route";

const mocks = vi.hoisted(() => ({
  requireApiAuth: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  rateLimit: vi.fn(),
  storageRemove: vi.fn(),
  insertResult: vi.fn(),
  insertPayload: vi.fn(),
  extractReceipt: vi.fn(),
  compareReceipt: vi.fn(),
}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));

vi.mock("@/lib/auth/security-utils", () => ({
  checkRateLimit: mocks.rateLimit,
  isAllowedOrigin: () => true,
}));

vi.mock("@/lib/auth/audit", () => ({
  recordAuditLog: vi.fn(),
}));

vi.mock("@/lib/payments/gemini-receipt", () => ({
  compareReceiptEvidence: mocks.compareReceipt,
  extractGpayReceipt: mocks.extractReceipt,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: mocks.createSupabaseAdminClient,
}));

describe("customer wallet deposit duplicate UTR handling", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_UPI_ID", "nexora@bank");
    vi.stubEnv("GEMINI_API_KEY", "");
    mocks.requireApiAuth.mockReset().mockResolvedValue({
      allowed: true,
      context: { userId: "customer-1" },
    });
    mocks.rateLimit.mockReset().mockResolvedValue({
      allowed: true,
      remaining: 4,
      retryAfterSeconds: 0,
    });
    mocks.storageRemove.mockReset().mockResolvedValue({ error: null });
    mocks.insertPayload.mockReset();
    mocks.extractReceipt.mockReset();
    mocks.compareReceipt.mockReset();
    mocks.insertResult.mockReset().mockResolvedValue({
      data: null,
      error: { code: "23505", message: "duplicate key value" },
    });
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      insert: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.limit.mockReturnValue(query);
    query.insert.mockImplementation((payload) => {
      mocks.insertPayload(payload);
      return {
      select: vi.fn().mockReturnValue({
        single: mocks.insertResult,
      }),
      };
    });
    const adminClient = {
      from: vi.fn(() => query),
      storage: {
        from: vi.fn(() => ({
          upload: vi.fn().mockResolvedValue({ error: null }),
          remove: mocks.storageRemove,
        })),
      },
    };
    mocks.createSupabaseAdminClient.mockReset().mockReturnValue(adminClient);
  });

  it("keeps a missing UPI configuration private while reporting a friendly unavailable state", async () => {
    vi.stubEnv("NEXT_PUBLIC_UPI_ID", "");
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    const form = new FormData();
    form.set("amountCents", "1200");
    form.set("utr", "ab12345678");
    form.set("geminiConsent", "true");

    const response = await POST(
      new Request("https://nexora.example/api/portals/customer/wallet/deposits", {
        method: "POST",
        body: form,
      })
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: "Online top-ups are temporarily unavailable. Please try again later.",
    });
    expect(errorLog).toHaveBeenCalledWith(
      "Wallet top-ups are disabled because NEXT_PUBLIC_UPI_ID is not configured."
    );
    errorLog.mockRestore();
  });

  it("returns a conflict and removes the uploaded receipt after a unique violation", async () => {
    const form = new FormData();
    form.set("amountCents", "1200");
    form.set("utr", "ab12345678");
    form.set("geminiConsent", "true");
    form.set(
      "receipt",
      new File(
        [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
        "receipt.png",
        { type: "image/png" }
      )
    );

    const response = await POST(
      new Request("https://nexora.example/api/portals/customer/wallet/deposits", {
        method: "POST",
        body: form,
      })
    );
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body).toEqual({
      error: "This payment reference has already been submitted.",
      code: "DUPLICATE_UTR",
    });
    expect(mocks.storageRemove).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringMatching(/^wallet-proofs\/customer-1\//)])
    );
  });

  it("removes the uploaded receipt and fails safely when insert returns no row", async () => {
    mocks.insertResult.mockResolvedValue({ data: null, error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const form = new FormData();
    form.set("amountCents", "1200");
    form.set("utr", "ab12345678");
    form.set("geminiConsent", "true");
    form.set(
      "receipt",
      new File(
        [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
        "receipt.png",
        { type: "image/png" }
      )
    );

    const response = await POST(
      new Request("https://nexora.example/api/portals/customer/wallet/deposits", {
        method: "POST",
        body: form,
      })
    );

    expect(response.status).toBe(500);
    expect(mocks.storageRemove).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringMatching(/^wallet-proofs\/customer-1\//)])
    );
  });

  it("keeps a Gemini failure as an unverified pending deposit", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    mocks.extractReceipt.mockRejectedValue(new Error("Gemini timeout"));
    mocks.insertResult.mockResolvedValue({
      data: { id: "deposit-1" },
      error: null,
    });
    vi.spyOn(console, "error").mockImplementation(() => {});

    const form = new FormData();
    form.set("amountCents", "1200");
    form.set("utr", "ab12345678");
    form.set("geminiConsent", "true");
    form.set(
      "receipt",
      new File(
        [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
        "receipt.png",
        { type: "image/png" }
      )
    );

    const response = await POST(
      new Request("https://nexora.example/api/portals/customer/wallet/deposits", {
        method: "POST",
        body: form,
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ aiStatus: "UNAVAILABLE" });
    expect(mocks.insertPayload).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "PENDING",
        metadata: expect.objectContaining({
          ai_review: expect.objectContaining({ status: "UNAVAILABLE" }),
        }),
      })
    );
  });
});
