export type DeliveryPreference = "STANDARD" | "EXPRESS";

export function getDeliveryPreference(serviceDetails: unknown): DeliveryPreference {
  if (!serviceDetails || typeof serviceDetails !== "object" || Array.isArray(serviceDetails)) {
    return "STANDARD";
  }
  const preference = (serviceDetails as Record<string, unknown>).deliveryPreference;
  return typeof preference === "string" && preference.trim().toUpperCase() === "EXPRESS"
    ? "EXPRESS"
    : "STANDARD";
}

export function getOrderPriority(preference: DeliveryPreference) {
  return preference === "EXPRESS" ? "URGENT" : "NORMAL";
}
