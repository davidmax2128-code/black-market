import { describe, expect, it } from "vitest";
import {
  MAX_PRODUCT_PRICE_CENTS,
  parseRupeesToCents,
} from "@/lib/products/pricing";

describe("product price input", () => {
  it("converts whole rupees and paise to integer cents", () => {
    expect(parseRupeesToCents("250")).toBe(25_000);
    expect(parseRupeesToCents("250.5")).toBe(25_050);
    expect(parseRupeesToCents("0.01")).toBe(1);
    expect(parseRupeesToCents("0")).toBe(0);
    expect(parseRupeesToCents("0.00")).toBe(0);
  });

  it("rejects malformed, negative, over-precision, and out-of-range values", () => {
    expect(parseRupeesToCents("")).toBeNull();
    expect(parseRupeesToCents("-1")).toBeNull();
    expect(parseRupeesToCents("1.001")).toBeNull();
    expect(parseRupeesToCents("21474836.48")).toBeNull();
    expect(parseRupeesToCents("not a price")).toBeNull();
    expect(parseRupeesToCents(String(MAX_PRODUCT_PRICE_CENTS / 100))).toBe(
      MAX_PRODUCT_PRICE_CENTS
    );
  });
});
