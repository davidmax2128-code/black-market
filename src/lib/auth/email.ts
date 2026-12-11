import "server-only";

export interface SendInvitationEmailParams {
  to: string;
  fullName: string;
  role: string;
  inviteUrl: string;
  expiresAtIso: string;
}

export async function sendStaffInvitationEmail(
  params: SendInvitationEmailParams
): Promise<{ delivered: boolean; provider: "resend" | "dev_console" }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from =
    process.env.EMAIL_FROM ?? "NEXORA Security <security@nexoradigital.studio>";

  if (!apiKey) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[NEXORA DEV EMAIL] Staff invitation prepared for ${params.to} (role=${params.role}, expires=${params.expiresAtIso})`
      );
    }
    return { delivered: false, provider: "dev_console" };
  }

  const html = `
    <div style="background:#070B14;color:#F8FAFC;font-family:Inter,Arial,sans-serif;padding:32px;border-radius:12px;">
      <h2 style="color:#22D3EE;margin-top:0;">NEXORA DIGITAL STUDIO</h2>
      <p>Hello ${escapeHtml(params.fullName)},</p>
      <p>You have been invited to join <strong>NEXORA Digital Studio</strong> with the authorized role of <strong>${escapeHtml(params.role)}</strong>.</p>
      <p>Mandatory two-step verification (TOTP authenticator MFA) will be required on your first sign-in.</p>
      <p style="margin:24px 0;">
        <a href="${params.inviteUrl}" style="background:#1677FF;color:#F8FAFC;padding:12px 24px;border-radius:8px;text-decoration:none;font-weight:600;">
          Accept Staff Invitation
        </a>
      </p>
      <p style="color:#94A3B8;font-size:13px;">This single-use invitation expires at ${escapeHtml(params.expiresAtIso)}. If you did not expect this invitation, please ignore it.</p>
    </div>
  `;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: `NEXORA — Authorized Staff Invitation (${params.role})`,
      html,
    }),
  });

  return { delivered: response.ok, provider: "resend" };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
