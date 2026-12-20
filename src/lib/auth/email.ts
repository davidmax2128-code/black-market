import "server-only";
import { getOptionalEnv } from "@/lib/env";

export interface SendInvitationEmailParams {
  to: string;
  fullName: string;
  role: string;
  inviteUrl: string;
  expiresAtIso: string;
}

export interface SendInvitationEmailResult {
  delivered: boolean;
  provider: "gmail" | "resend" | "dev_console";
  error?: string;
}

export interface SendContactEmailParams {
  name: string;
  email: string;
  subject: string;
  message: string;
}

export interface SendContactReplyEmailParams {
  name: string;
  email: string;
  subject: string;
  message: string;
}

function getBrandedSender(fallback: string): string {
  const configured = getOptionalEnv().EMAIL_FROM?.trim() ?? fallback;
  return configured.replace(/\bNEXORA\b/gi, "Black Market");
}

export async function sendContactEmail(
  params: SendContactEmailParams
): Promise<void> {
  const env = getOptionalEnv();
  const apiKey = env.RESEND_API_KEY?.trim();
  const recipient = env.CONTACT_EMAIL?.trim();
  const from = getBrandedSender(
    "Black Market Digital Studio <security@nexoradigital.studio>"
  );

  const senderAddress = /<([^<>]+)>$/.exec(from)?.[1] ?? from;
  if (
    !apiKey ||
    !recipient ||
    !isSafeEmailAddress(recipient) ||
    !from ||
    /[\r\n]/.test(from) ||
    !isSafeEmailAddress(senderAddress)
  ) {
    throw new Error("Contact email delivery is not configured.");
  }

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        reply_to: params.email,
        subject: `Black Market website inquiry: ${params.subject}`,
        text: [
          `Name: ${params.name}`,
          `Email: ${params.email}`,
          `Subject: ${params.subject}`,
          "",
          params.message,
        ].join("\n"),
      }),
    });
  } catch {
    throw new Error("Could not connect to the contact email service.");
  }

  if (!response.ok) {
    throw new Error(`Contact email provider returned HTTP ${response.status}.`);
  }
}

export async function sendContactReplyEmail(
  params: SendContactReplyEmailParams
): Promise<void> {
  const env = getOptionalEnv();
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = getBrandedSender(
    "Black Market Digital Studio <security@nexoradigital.studio>"
  );
  const senderAddress = /<([^<>]+)>$/.exec(from)?.[1] ?? from;
  if (
    !apiKey ||
    !isSafeEmailAddress(params.email) ||
    !from ||
    /[\r\n]/.test(from) ||
    !isSafeEmailAddress(senderAddress)
  ) {
    throw new Error("Contact reply email delivery is not configured.");
  }

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.email],
        subject: `Re: ${params.subject}`,
        text: [
          `Hello ${params.name},`,
          "",
          params.message,
          "",
          "Black Market Digital Studio",
        ].join("\n"),
      }),
    });
  } catch {
    throw new Error("Could not connect to the contact reply email service.");
  }

  if (!response.ok) {
    throw new Error(`Contact reply email provider returned HTTP ${response.status}.`);
  }
}

interface GmailConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  senderEmail: string;
}

export async function sendStaffInvitationEmail(
  params: SendInvitationEmailParams
): Promise<SendInvitationEmailResult> {
  const gmailConfig = getGmailConfig();
  if (gmailConfig.configured) {
    if (!gmailConfig.config) {
      return {
        delivered: false,
        provider: "gmail",
        error: `Gmail invitation email is missing configuration: ${gmailConfig.missing.join(", ")}.`,
      };
    }

    return sendWithGmail(params, gmailConfig.config);
  }

  const env = getOptionalEnv();
  const apiKey = env.RESEND_API_KEY;
  const from = getBrandedSender(
    "Black Market Security <security@nexoradigital.studio>"
  );

  if (!apiKey) {
    if (env.NODE_ENV !== "production") {
      console.info(
        `[BLACK MARKET DEV EMAIL] Staff invitation prepared for ${params.to} (role=${params.role}, expires=${params.expiresAtIso})`
      );
    }
    return {
      delivered: false,
      provider: "dev_console",
      error: "No invitation email provider is configured.",
    };
  }

  const html = createInvitationHtml(params);
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: `Black Market — Authorized Staff Invitation (${params.role})`,
        html,
      }),
    });
  } catch {
    return {
      delivered: false,
      provider: "resend",
      error: "Could not connect to the Resend email service.",
    };
  }

  return response.ok
    ? { delivered: true, provider: "resend" }
    : {
        delivered: false,
        provider: "resend",
        error: `Resend rejected the invitation email (HTTP ${response.status}).`,
      };
}

function getGmailConfig():
  | { configured: false }
  | { configured: true; config: GmailConfig; missing: [] }
  | { configured: true; config: null; missing: string[] } {
  const env = getOptionalEnv();
  const values = {
    GMAIL_OAUTH_CLIENT_ID: env.GMAIL_OAUTH_CLIENT_ID?.trim(),
    GMAIL_OAUTH_CLIENT_SECRET: env.GMAIL_OAUTH_CLIENT_SECRET?.trim(),
    GMAIL_OAUTH_REFRESH_TOKEN: env.GMAIL_OAUTH_REFRESH_TOKEN?.trim(),
    GMAIL_SENDER_EMAIL: env.GMAIL_SENDER_EMAIL?.trim(),
  };
  const configured = Object.values(values).some(Boolean);
  if (!configured) {
    return { configured: false };
  }

  const missing = Object.entries(values)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missing.length > 0) {
    return { configured: true, config: null, missing };
  }

  const clientId = values.GMAIL_OAUTH_CLIENT_ID;
  const clientSecret = values.GMAIL_OAUTH_CLIENT_SECRET;
  const refreshToken = values.GMAIL_OAUTH_REFRESH_TOKEN;
  const senderEmail = values.GMAIL_SENDER_EMAIL;
  if (!clientId || !clientSecret || !refreshToken || !senderEmail) {
    return {
      configured: true,
      config: null,
      missing: ["One or more Gmail OAuth settings are empty."],
    };
  }

  if (!isSafeEmailAddress(senderEmail)) {
    return {
      configured: true,
      config: null,
      missing: ["GMAIL_SENDER_EMAIL (must be a valid email address)"],
    };
  }

  return {
    configured: true,
    config: {
      clientId,
      clientSecret,
      refreshToken,
      senderEmail,
    },
    missing: [],
  };
}

async function sendWithGmail(
  params: SendInvitationEmailParams,
  config: GmailConfig
): Promise<SendInvitationEmailResult> {
  if (!isSafeEmailAddress(params.to)) {
    return {
      delivered: false,
      provider: "gmail",
      error: "The invitation recipient email address is invalid.",
    };
  }

  let tokenResponse: Response;
  try {
    tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
        grant_type: "refresh_token",
      }),
    });
  } catch {
    return {
      delivered: false,
      provider: "gmail",
      error: "Could not connect to Google's OAuth service.",
    };
  }

  const tokenData = (await tokenResponse.json().catch(() => null)) as
    | { access_token?: unknown }
    | null;
  if (
    !tokenResponse.ok ||
    !tokenData ||
    typeof tokenData.access_token !== "string"
  ) {
    return {
      delivered: false,
      provider: "gmail",
      error: `Gmail authorization failed (HTTP ${tokenResponse.status}). Check the OAuth credentials, refresh token, and gmail.send permission.`,
    };
  }

  const raw = createRawMessage(params, config.senderEmail);
  let sendResponse: Response;
  try {
    sendResponse = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ raw }),
      }
    );
  } catch {
    return {
      delivered: false,
      provider: "gmail",
      error: "Could not connect to the Gmail API.",
    };
  }

  return sendResponse.ok
    ? { delivered: true, provider: "gmail" }
    : {
        delivered: false,
        provider: "gmail",
        error: `Gmail rejected the invitation email (HTTP ${sendResponse.status}). Check that the Gmail API is enabled and the sender account is authorized.`,
      };
}

function createInvitationHtml(params: SendInvitationEmailParams): string {
  return `
    <div style="background:#070B14;color:#F8FAFC;font-family:Inter,Arial,sans-serif;padding:32px;border-radius:12px;">
      <h2 style="color:#22D3EE;margin-top:0;">BLACK MARKET DIGITAL STUDIO</h2>
      <p>Hello ${escapeHtml(params.fullName)},</p>
      <p>You have been invited to join <strong>Black Market Digital Studio</strong> with the authorized role of <strong>${escapeHtml(params.role)}</strong>.</p>
      <p>${params.role === "SUPER_ADMIN" ? "Super Admin accounts require TOTP setup and verification." : "Your employee account activates as soon as you accept this invitation and sign in with this exact email. No separate account-activation approval is required."}</p>
      <p style="margin:24px 0;">
        <a href="${escapeHtml(params.inviteUrl)}" style="background:#1677FF;color:#F8FAFC;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">
          Accept Staff Invitation
        </a>
      </p>
      <p style="color:#94A3B8;font-size:13px;">This single-use invitation expires at ${escapeHtml(params.expiresAtIso)}. If you did not expect this invitation, please ignore it.</p>
    </div>
  `;
}

function createRawMessage(
  params: SendInvitationEmailParams,
  senderEmail: string
): string {
  const subject = `Black Market — Authorized Staff Invitation (${params.role})`;
  const html = createInvitationHtml(params);
  const message = [
    `From: Black Market Security <${senderEmail}>`,
    `To: ${params.to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`,
    "MIME-Version: 1.0",
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    Buffer.from(html, "utf8").toString("base64"),
  ].join("\r\n");

  return Buffer.from(message, "utf8").toString("base64url");
}

function isSafeEmailAddress(email: string): boolean {
  return (
    !/[\r\n<>]/.test(email) &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  );
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
