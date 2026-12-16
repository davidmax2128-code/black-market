import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createWorkerRequestTimeout } from "@/lib/worker/request-timeout";

describe("Worker request timeout", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("aborts requests after the configured delay", () => {
    const timeout = createWorkerRequestTimeout(15000);

    vi.advanceTimersByTime(14999);
    expect(timeout.controller.signal.aborted).toBe(false);

    vi.advanceTimersByTime(1);
    expect(timeout.controller.signal.aborted).toBe(true);
    timeout.clear();
  });

  it("cleans up the timer when a request finishes early", () => {
    const timeout = createWorkerRequestTimeout(15000);

    timeout.clear();
    vi.advanceTimersByTime(15000);

    expect(timeout.controller.signal.aborted).toBe(false);
  });
});
