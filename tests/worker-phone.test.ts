import { describe, expect, it } from "vitest";
import {
  getTwilioVerifyConfig,
  normalizePhoneNumber,
  normalizeWorkerPhoneNumber,
} from "@/lib/auth/worker-phone";

describe("worker phone contact validation", () => {
  it("normalizes valid international numbers to E.164", () => {
    expect(normalizeWorkerPhoneNumber("+91 98765 43210")).toBe("+919876543210");
    expect(normalizeWorkerPhoneNumber("+1 (415) 555-2671")).toBe("+14155552671");
    expect(normalizePhoneNumber("+44 20 7946 0958")).toBe("+442079460958");
  });

  it("rejects incomplete, invalid, and non-international numbers", () => {
    expect(normalizeWorkerPhoneNumber("9876543210")).toBeNull();
    expect(normalizeWorkerPhoneNumber("+10000000000")).toBeNull();
    expect(normalizeWorkerPhoneNumber("not a phone number")).toBeNull();
  });

  it("enables Twilio Verify only when all server credentials are present", () => {
    expect(getTwilioVerifyConfig({})).toBeNull();
    expect(
      getTwilioVerifyConfig({
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "test-token",
      })
    ).toBeNull();
    expect(
      getTwilioVerifyConfig({
        TWILIO_ACCOUNT_SID: "AC123",
        TWILIO_AUTH_TOKEN: "test-token",
        TWILIO_VERIFY_SERVICE_SID: "VA123",
      })
    ).toEqual({
      accountSid: "AC123",
      authToken: "test-token",
      serviceSid: "VA123",
    });
  });
});
