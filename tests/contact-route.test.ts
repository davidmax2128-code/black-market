import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/security-utils", () => ({
  checkRateLimit: vi.fn(),
  getClientMetadata: vi.fn(() => ({
    ipAddress: "203.0.113.10",
    userAgent: "test",
  })),
  isAllowedOrigin: vi.fn(),
}));
vi.mock("@/lib/auth/email", () => ({ sendContactEmail: vi.fn() }));

import { POST } from "@/app/api/contact/route";
import {
  checkRateLimit,
  isAllowedOrigin,
} from "@/lib/auth/security-utils";
import { sendContactEmail } from "@/lib/auth/email";

const validContact = {
  name: "Alex Doe",
  email: "alex@example.com",
  subject: "Website project",
  message: "I would like to discuss a new company website.",
};

describe("public contact endpoint", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isAllowedOrigin).mockReturnValue(true);
    vi.mocked(checkRateLimit).mockResolvedValue({
      allowed: true,
      remaining: 4,
      retryAfterSeconds: 0,
    });
    vi.mocked(sendContactEmail).mockResolvedValue(undefined);
  });

  it("rejects cross-origin requests before touching the limiter or email provider", async () => {
    vi.mocked(isAllowedOrigin).mockReturnValue(false);
    const response = await POST(
      new Request("https://nexora.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validContact),
      })
    );

    expect(response.status).toBe(403);
    expect(checkRateLimit).not.toHaveBeenCalled();
    expect(sendContactEmail).not.toHaveBeenCalled();
  });

  it("validates fields and forwards only valid contact details", async () => {
    const invalid = await POST(
      new Request("https://nexora.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...validContact, email: "not-an-email" }),
      })
    );
    expect(invalid.status).toBe(400);
    expect(sendContactEmail).not.toHaveBeenCalled();

    const invalidSubject = await POST(
      new Request("https://nexora.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...validContact, subject: "project\ninjection" }),
      })
    );
    expect(invalidSubject.status).toBe(400);
    expect(sendContactEmail).not.toHaveBeenCalled();

    const response = await POST(
      new Request("https://nexora.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validContact),
      })
    );
    expect(response.status).toBe(200);
    expect(sendContactEmail).toHaveBeenCalledWith(validContact);
  });

  it("enforces the distributed per-IP submission limit", async () => {
    vi.mocked(checkRateLimit).mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 120,
    });
    const response = await POST(
      new Request("https://nexora.example/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(validContact),
      })
    );

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(sendContactEmail).not.toHaveBeenCalled();
  });

  it("returns a generic error when email delivery is unavailable", async () => {
    vi.mocked(sendContactEmail).mockRejectedValueOnce(
      new Error("provider credential should remain private")
    );
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const response = await POST(
        new Request("https://nexora.example/api/contact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(validContact),
        })
      );
      const payload = (await response.json()) as {
        error: string;
        code: string;
      };
      expect(response.status).toBe(503);
      expect(payload.code).toBe("CONTACT_UNAVAILABLE");
      expect(payload.error).not.toContain("credential");
    } finally {
      logError.mockRestore();
    }
  });
});
