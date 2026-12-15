import { parsePhoneNumberFromString } from "libphonenumber-js";
import { getOptionalEnv, type ServerEnv } from "@/lib/env";

export interface TwilioVerifyConfig {
  accountSid: string;
  authToken: string;
  serviceSid: string;
}

export function normalizeWorkerPhoneNumber(value: string): string | null {
  const parsed = parsePhoneNumberFromString(value.trim());
  return parsed?.isValid() ? parsed.number : null;
}

export const normalizePhoneNumber = normalizeWorkerPhoneNumber;

export function getTwilioVerifyConfig(
  env: Pick<
    ServerEnv,
    "TWILIO_ACCOUNT_SID" | "TWILIO_AUTH_TOKEN" | "TWILIO_VERIFY_SERVICE_SID"
  > = getOptionalEnv()
): TwilioVerifyConfig | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = env.TWILIO_VERIFY_SERVICE_SID?.trim();
  return accountSid && authToken && serviceSid
    ? { accountSid, authToken, serviceSid }
    : null;
}
