import { describe, expect, it, vi } from "vitest";
import { apiErrorResponse } from "@/lib/api/error-response";

describe("API error responses", () => {
  it("logs the underlying error but returns only a generic message and stable code", async () => {
    const error = new Error("database credentials leaked");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = apiErrorResponse(error, "api/test");
    const body = await response.json();

    const requestId = response.headers.get("x-request-id");
    expect(requestId).toBeTruthy();
    expect(log).toHaveBeenCalledWith(`[api/test] requestId=${requestId}`, error);
    expect(body).toEqual({
      error: "The request could not be completed.",
      code: "INTERNAL_ERROR",
    });
    expect(response.status).toBe(500);
    expect(response.headers.get("x-request-id")).toBe(requestId);
    expect(JSON.stringify(body)).not.toContain("database credentials");
    log.mockRestore();
  });
});
