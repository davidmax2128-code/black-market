import { parsePhoneNumberFromString } from "libphonenumber-js";

export function normalizeWorkerPhoneNumber(value: string): string | null {
  const parsed = parsePhoneNumberFromString(value.trim());
  return parsed?.isValid() ? parsed.number : null;
}

export function normalizePhoneNumber(value: string): string | null {
  const parsed = parsePhoneNumberFromString(value.trim(), "IN");
  return parsed?.isValid() ? parsed.number : null;
}
