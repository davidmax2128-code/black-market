import { describe, expect, it } from "vitest";
import {
  getPasskeyErrorMessage,
  getPasskeyReauthenticationPath,
} from "@/components/auth/FinancePasskeyFlow";

describe("Finance passkey error messages", () => {
  it("explains how to retry when the browser cancels or times out", () => {
    expect(
      getPasskeyErrorMessage(
        new DOMException("The operation timed out.", "NotAllowedError")
      )
    ).toContain("Complete the Windows Hello or device prompt");
  });

  it("preserves other browser errors for diagnosis", () => {
    expect(getPasskeyErrorMessage(new Error("Unexpected failure"))).toBe(
      "Unexpected failure"
    );
  });

  it("returns unauthenticated Finance users to sign-in without bypassing verification", () => {
    expect(getPasskeyReauthenticationPath(401)).toBe(
      "/finance/login?reason=auth_required"
    );
    expect(getPasskeyReauthenticationPath(409)).toBeNull();
    expect(getPasskeyReauthenticationPath(500)).toBeNull();
  });
});
