import { describe, expect, it } from "vitest";
import { MOTION_TOKENS, shouldReduceMotion } from "@/lib/motion";

describe("customer motion preferences", () => {
  it("respects reduced-motion preferences and the user's pause setting", () => {
    expect(shouldReduceMotion(true, false)).toBe(true);
    expect(shouldReduceMotion(false, true)).toBe(true);
    expect(shouldReduceMotion(false, false)).toBe(false);
    expect(shouldReduceMotion(undefined, false)).toBe(true);
  });

  it("keeps customer tab transitions below 250 milliseconds", () => {
    expect(MOTION_TOKENS.duration.standard).toBeLessThan(0.25);
  });
});
