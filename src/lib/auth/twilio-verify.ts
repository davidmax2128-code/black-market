import type { TwilioVerifyConfig } from "@/lib/auth/worker-phone";

export async function requestTwilioVerify(
  endpoint: "Verifications" | "VerificationCheck",
  phoneNumber: string,
  config: TwilioVerifyConfig,
  code?: string
): Promise<
  | { kind: "ok"; reference: string }
  | { kind: "not_approved" }
  | { kind: "failed"; status?: number }
> {
  const authorization = Buffer.from(
    `${config.accountSid}:${config.authToken}`
  ).toString("base64");
  const fields = new URLSearchParams({ To: phoneNumber });
  if (endpoint === "Verifications") {
    fields.set("Channel", "sms");
  } else if (code) {
    fields.set("Code", code);
  }

  let response: Response;
  try {
    response = await fetch(
      `https://verify.twilio.com/v2/Services/${encodeURIComponent(config.serviceSid)}/${endpoint}`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${authorization}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: fields,
        signal: AbortSignal.timeout(10000),
      }
    );
  } catch {
    return { kind: "failed" };
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    return response.status === 400 || response.status === 404
      ? { kind: "not_approved" }
      : { kind: "failed", status: response.status };
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !("status" in payload) ||
    typeof payload.status !== "string"
  ) {
    return { kind: "failed", status: response.status };
  }

  if (endpoint === "Verifications") {
    if (!("sid" in payload) || typeof payload.sid !== "string") {
      return { kind: "failed", status: response.status };
    }
    return { kind: "ok", reference: payload.sid };
  }

  return payload.status === "approved"
    ? { kind: "ok", reference: "" }
    : { kind: "not_approved" };
}
