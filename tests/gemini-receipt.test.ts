import { describe, expect, it } from "vitest";
import { compareReceiptEvidence } from "@/lib/payments/gemini-receipt";

describe("Google Pay receipt evidence comparison", () => {
  it("matches the extracted UTR and amount without claiming settlement", () => {
    const result = compareReceiptEvidence(
      {
        transaction_reference: "1234-5678-9012",
        amount_rupees: "1,250.00",
        recipient_upi_id: "nexora@bank",
        google_pay_ui_detected: true,
      },
      {
        utr: "123456789012",
        amountCents: 125000,
        upiId: "nexora@bank",
      }
    );

    expect(result).toMatchObject({
      status: "MATCH",
      referenceMatch: true,
      amountMatch: true,
      recipientMatch: true,
      googlePayUiDetected: true,
    });
  });

  it("flags mismatched payment details and treats unreadable evidence as inconclusive", () => {
    const mismatch = compareReceiptEvidence(
      {
        transaction_reference: "111222333444",
        amount_rupees: "500",
        recipient_upi_id: "",
        google_pay_ui_detected: true,
      },
      { utr: "999888777666", amountCents: 50000, upiId: "nexora@bank" }
    );
    const inconclusive = compareReceiptEvidence(
      {
        transaction_reference: "",
        amount_rupees: "",
        recipient_upi_id: "",
        google_pay_ui_detected: false,
      },
      { utr: "999888777666", amountCents: 50000, upiId: "nexora@bank" }
    );

    expect(mismatch.status).toBe("MISMATCH");
    expect(inconclusive.status).toBe("INCONCLUSIVE");
  });

  it("does not claim a match when the receipt recipient is unreadable", () => {
    const result = compareReceiptEvidence(
      {
        transaction_reference: "123456789012",
        amount_rupees: "500",
        recipient_upi_id: "",
        google_pay_ui_detected: true,
      },
      { utr: "123456789012", amountCents: 50000, upiId: "nexora@bank" }
    );

    expect(result.status).toBe("INCONCLUSIVE");
    expect(result.recipientMatch).toBeNull();
  });
});
