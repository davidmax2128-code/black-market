import { describe, expect, it } from "vitest";
import {
  getMissingOrderRequirements,
  getReceiptFileError,
  getTopupStepError,
} from "@/components/customer/workspace/workspace-model";

describe("customer workspace form helpers", () => {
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
});
