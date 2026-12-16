import { describe, expect, it } from "vitest";
import { getPasswordStrength } from "@/lib/auth/password-strength";

describe("password strength feedback", () => {
  it("does not score an empty password", () => {
    expect(getPasswordStrength("")).toEqual({
      score: 0,
      label: "Empty",
      valid: false,
    });
  });

  it("distinguishes a password that meets the minimum length from a stronger one", () => {
    expect(getPasswordStrength("abcdefghij")).toMatchObject({
      score: 2,
      label: "Weak",
      valid: true,
    });
    expect(getPasswordStrength("StrongPass10!")).toMatchObject({
      score: 5,
      label: "Strong",
      valid: true,
    });
  });
});
