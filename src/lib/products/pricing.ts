export const MAX_PRODUCT_PRICE_CENTS = 2_147_483_647;

export function parseRupeesToCents(value: string): number | null {
  const match = value.trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;

  const rupees = Number(match[1]);
  if (!Number.isSafeInteger(rupees)) return null;

  const paise = Number((match[2] ?? "").padEnd(2, "0") || "0");
  const cents = rupees * 100 + paise;
  if (
    !Number.isSafeInteger(cents) ||
    cents < 0 ||
    cents > MAX_PRODUCT_PRICE_CENTS
  ) {
    return null;
  }
  return cents;
}
