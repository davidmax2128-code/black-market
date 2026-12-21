import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  requireApiAuth: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/guards", () => ({
  requireApiAuth: mocks.requireApiAuth,
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc }),
}));

import { POST } from "@/app/api/portals/worker/profile/route";

const url = "https://app.example/api/portals/worker/profile";

function makeRequest(body: unknown, origin = "https://app.example") {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(origin ? { Origin: origin } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("worker phone save API", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example");
    mocks.rpc.mockReset();
    mocks.requireApiAuth.mockReset();
    mocks.requireApiAuth.mockResolvedValue({
      allowed: true,
      context: { userId: "worker-1", role: "WORKER" },
    });
  });

  it("rejects cross-origin phone saves", async () => {
    const response = await POST(
      makeRequest(
        { action: "save_phone", phoneNumber: "+14155552671" },
        "https://attacker.example"
      )
    );

    expect(response.status).toBe(403);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rejects invalid numbers and legacy verification actions", async () => {
    const invalidNumberResponse = await POST(
      makeRequest({ action: "save_phone", phoneNumber: "555" })
    );
    const verificationResponse = await POST(
      makeRequest({ action: "request_phone_verification", phoneNumber: "+14155552671" })
    );

    expect(invalidNumberResponse.status).toBe(400);
    expect(verificationResponse.status).toBe(400);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("saves a normalized international number without SMS verification", async () => {
    mocks.rpc.mockResolvedValue({
      data: [{
        phone_number: "+14155552671",
        phone_verified_at: null,
        phone_submitted_at: "2025-01-01T00:00:00.000Z",
      }],
      error: null,
    });

    const response = await POST(
      makeRequest({ action: "save_phone", phoneNumber: "+1 (415) 555-2671" })
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("save_worker_phone", {
      p_worker_id: "worker-1",
      p_phone_number: "+14155552671",
    });
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      status: "SAVED",
    });
  });

  it("saves an active Super Admin's own staff phone number", async () => {
    mocks.requireApiAuth.mockResolvedValueOnce({
      allowed: true,
      context: { userId: "super-admin-1", role: "SUPER_ADMIN" },
    });
    mocks.rpc.mockResolvedValue({
      data: [{
        phone_number: "+919003027152",
        phone_verified_at: null,
        phone_submitted_at: "2025-01-01T00:00:00.000Z",
      }],
      error: null,
    });

    const response = await POST(
      makeRequest({ action: "save_phone", phoneNumber: "+919003027152" })
    );

    expect(response.status).toBe(200);
    expect(mocks.rpc).toHaveBeenCalledWith("save_worker_phone", {
      p_worker_id: "super-admin-1",
      p_phone_number: "+919003027152",
    });
  });
});
