export const customerWorkspaceTabs = [
  "dashboard",
  "new-order",
  "orders",
  "projects",
  "invoices",
  "profile",
  "settings",
  "notifications",
  "support",
  "feedback",
] as const;

export type CustomerWorkspaceTab = (typeof customerWorkspaceTabs)[number];

export function isCustomerWorkspaceTab(
  value: string | undefined
): value is CustomerWorkspaceTab {
  return customerWorkspaceTabs.some((tab) => tab === value);
}

export function resolveCustomerWorkspaceTab(
  value: string | undefined
): CustomerWorkspaceTab {
  if (value === "wallet") return "new-order";
  return isCustomerWorkspaceTab(value) ? value : "dashboard";
}

export function getCustomerTabNavigationHref(
  pathname: string,
  tab: CustomerWorkspaceTab
): string | null {
  return pathname === "/customer" ? null : `/customer?tab=${tab}`;
}
