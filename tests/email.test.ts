import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  sendContactEmail,
  sendContactReplyEmail,
  sendStaffInvitationEmail,
} from "@/lib/auth/email";

const fetchMock = vi.fn<typeof fetch>();

const invitation = {
  to: "worker@example.com",
  fullName: "Paul Davidson",
  role: "WORKER",
  inviteUrl: "https://nexora.example/auth/invite?token=secret&source=email",
  expiresAtIso: "2026-12-14T12:00:00.000Z",
};

describe("staff invitation email delivery", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GMAIL_OAUTH_CLIENT_ID", "gmail-client-id");
    vi.stubEnv("GMAIL_OAUTH_CLIENT_SECRET", "gmail-client-secret");
    vi.stubEnv("GMAIL_OAUTH_REFRESH_TOKEN", "gmail-refresh-token");
    vi.stubEnv("GMAIL_SENDER_EMAIL", "owner@gmail.com");
    vi.stubEnv("RESEND_API_KEY", "resend-api-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });

  describe("public contact email delivery", () => {
    beforeEach(() => {
      vi.stubEnv("RESEND_API_KEY", "resend-contact-key");
      vi.stubEnv("CONTACT_EMAIL", "studio@example.com");
      vi.stubEnv("EMAIL_FROM", "NEXORA Studio <studio-sender@example.com>");
      vi.stubGlobal("fetch", fetchMock);
      fetchMock.mockReset();
    });

    afterEach(() => {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    });

    it("sends a plain-text message to the configured inbox with reply-to", async () => {
      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
      await sendContactEmail({
        name: "Alex Doe",
        email: "alex@example.com",
        subject: "Website project",
        message: "I would like to discuss a new company website.",
      });

      expect(fetchMock).toHaveBeenCalledWith(
        "https://api.resend.com/emails",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            Authorization: "Bearer resend-contact-key",
          }),
        })
      );
      const request = fetchMock.mock.calls[0][1] as RequestInit;
      expect(JSON.parse(String(request.body))).toMatchObject({
        from: "Black Market Studio <studio-sender@example.com>",
        to: ["studio@example.com"],
        reply_to: "alex@example.com",
        text: expect.stringContaining("I would like to discuss"),
      });
    });

    it("fails explicitly when the recipient is not configured", async () => {
      vi.stubEnv("CONTACT_EMAIL", "");
      await expect(
        sendContactEmail({
          name: "Alex Doe",
          email: "alex@example.com",
          subject: "Website project",
          message: "I would like to discuss a new company website.",
        })
      ).rejects.toThrow("Contact email delivery is not configured.");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("emails a portal reply to the inquiry sender without exposing it to other recipients", async () => {
      fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));
      await sendContactReplyEmail({
        name: "Alex Doe",
        email: "alex@example.com",
        subject: "Website project",
        message: "We can help with that project.",
      });

      const request = fetchMock.mock.calls[0][1] as RequestInit;
      expect(JSON.parse(String(request.body))).toMatchObject({
        from: "Black Market Studio <studio-sender@example.com>",
        to: ["alex@example.com"],
        subject: "Re: Website project",
        text: expect.stringContaining("We can help with that project."),
      });
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends through Gmail when configured and formats the invitation message", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "gmail-access-token" }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));

    const result = await sendStaffInvitationEmail({
      ...invitation,
      fullName: "Paul <script>alert('x')</script>",
    });

    expect(result).toEqual({ delivered: true, provider: "gmail" });
    const tokenRequest = fetchMock.mock.calls[0][1] as RequestInit;
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://oauth2.googleapis.com/token",
      expect.objectContaining({ method: "POST" })
    );
    expect(String(tokenRequest.body)).toContain("grant_type=refresh_token");

    const sendCall = fetchMock.mock.calls[1];
    expect(sendCall[0]).toBe(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"
    );
    const sendBody = JSON.parse(
      String((sendCall[1] as RequestInit).body)
    ) as { raw: string };
    const mimeMessage = Buffer.from(sendBody.raw, "base64url").toString(
      "utf8"
    );
    const messageHtml = Buffer.from(
      mimeMessage.split("\r\n\r\n")[1],
      "base64"
    ).toString("utf8");

    expect(mimeMessage).toContain("From: Black Market Security <owner@gmail.com>");
    expect(mimeMessage).toContain("To: worker@example.com");
    expect(messageHtml).toContain("token=secret&amp;source=email");
    expect(messageHtml).toContain(
      "Hello Paul &lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;"
    );
    expect(messageHtml).not.toContain("<script>");
  });

  it("reports incomplete Gmail configuration instead of falling back to Resend", async () => {
    vi.stubEnv("GMAIL_OAUTH_REFRESH_TOKEN", "");

    const result = await sendStaffInvitationEmail(invitation);

    expect(result).toMatchObject({
      delivered: false,
      provider: "gmail",
      error: expect.stringContaining("GMAIL_OAUTH_REFRESH_TOKEN"),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports Gmail authorization failures without attempting to send", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })
    );

    const result = await sendStaffInvitationEmail(invitation);

    expect(result).toMatchObject({
      delivered: false,
      provider: "gmail",
      error: expect.stringContaining("HTTP 400"),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports Gmail send failures to the caller", async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: "gmail-access-token" }), {
          status: 200,
        })
      )
      .mockResolvedValueOnce(new Response("{}", { status: 403 }));

    const result = await sendStaffInvitationEmail(invitation);

    expect(result).toMatchObject({
      delivered: false,
      provider: "gmail",
      error: expect.stringContaining("HTTP 403"),
    });
  });

  it("preserves Resend delivery when Gmail is not configured", async () => {
    vi.stubEnv("GMAIL_OAUTH_CLIENT_ID", "");
    vi.stubEnv("GMAIL_OAUTH_CLIENT_SECRET", "");
    vi.stubEnv("GMAIL_OAUTH_REFRESH_TOKEN", "");
    vi.stubEnv("GMAIL_SENDER_EMAIL", "");
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 200 }));

    const result = await sendStaffInvitationEmail(invitation);

    expect(result).toEqual({ delivered: true, provider: "resend" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.any(Object)
    );
  });
});
