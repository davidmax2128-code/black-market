import { describe, expect, it } from "vitest";
import {
  customerWorkspaceTabs,
  getCustomerTabNavigationHref,
  resolveCustomerWorkspaceTab,
} from "@/lib/customer/navigation";

describe("customer workspace sidebar navigation", () => {
  it("keeps workspace tabs in place on the main customer page", () => {
    expect(getCustomerTabNavigationHref("/customer", "profile")).toBeNull();
  });

  it("no longer exposes a wallet workspace tab", () => {
    expect(customerWorkspaceTabs).not.toContain("wallet");
  });

  it("routes legacy wallet links into direct order payments", () => {
    expect(resolveCustomerWorkspaceTab("wallet")).toBe("new-order");
    expect(
      getCustomerTabNavigationHref("/customer/profile", "wallet")
    ).toBe("/customer?tab=new-order");
  });

  it("includes the dedicated customer notification tab", () => {
    expect(getCustomerTabNavigationHref("/customer", "notifications")).toBeNull();
    expect(
      getCustomerTabNavigationHref("/customer/profile", "notifications")
    ).toBe("/customer?tab=notifications");
  });

  it("returns to the selected workspace tab from a customer subpage", () => {
    expect(getCustomerTabNavigationHref("/customer/profile", "new-order")).toBe(
      "/customer?tab=new-order"
    );
    expect(getCustomerTabNavigationHref("/customer/messages", "profile")).toBe(
      "/customer?tab=profile"
    );
  });

  it("uses the query tab when returning from the dedicated profile page", () => {
    expect(getCustomerTabNavigationHref("/customer/profile", "profile")).toBe(
      "/customer?tab=profile"
    );
  });
});
