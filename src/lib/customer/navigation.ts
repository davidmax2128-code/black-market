export const customerWorkspaceTabs = [
  "dashboard",
  "wallet",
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

export function getCustomerTabNavigationHref(
  pathname: string,
  tab: CustomerWorkspaceTab
): string | null {
  return pathname === "/customer" ? null : `/customer?tab=${tab}`;
}
