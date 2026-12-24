import { describe, expect, it } from "vitest";
import { normalizePhoneNumber, normalizeWorkerPhoneNumber } from "@/lib/auth/worker-phone";

describe("worker phone contact validation", () => {
  it("normalizes valid international numbers to E.164", () => {
    expect(normalizeWorkerPhoneNumber("+91 98765 43210")).toBe("+919876543210");
    expect(normalizeWorkerPhoneNumber("+1 (415) 555-2671")).toBe("+14155552671");
    expect(normalizePhoneNumber("+44 20 7946 0958")).toBe("+442079460958");
  });

  it("saves Indian national-format customer numbers without requiring a calling code", () => {
    expect(normalizePhoneNumber("9876543210")).toBe("+919876543210");
    expect(normalizePhoneNumber("+91 98765 43210")).toBe("+919876543210");
  });

  it("rejects incomplete, invalid, and non-international numbers", () => {
    expect(normalizeWorkerPhoneNumber("9876543210")).toBeNull();
    expect(normalizeWorkerPhoneNumber("+10000000000")).toBeNull();
    expect(normalizeWorkerPhoneNumber("not a phone number")).toBeNull();
  });

});
