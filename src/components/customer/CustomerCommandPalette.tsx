"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import {
  customerWorkspaceTabs,
  type CustomerWorkspaceTab,
} from "@/lib/customer/navigation";

const tabLabels: Record<CustomerWorkspaceTab, string> = {
  dashboard: "Dashboard",
  "new-order": "New order",
  orders: "Orders",
  projects: "Projects",
  invoices: "Invoices",
  profile: "Profile",
  settings: "Settings",
  notifications: "Notifications",
  support: "Support",
  feedback: "Feedback",
};

export function CustomerCommandPalette({
  onSelectTab,
  onClose,
}: {
  onSelectTab: (tab: CustomerWorkspaceTab) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");

  const matchingTabs = useMemo(
    () =>
      customerWorkspaceTabs.filter((tab) =>
        tabLabels[tab].toLowerCase().includes(query.trim().toLowerCase())
      ),
    [query]
  );

  function chooseTab(tab: CustomerWorkspaceTab) {
    onClose();
    setQuery("");
    onSelectTab(tab);
  }

  return (
    <Dialog
      open
      onClose={() => {
        onClose();
        setQuery("");
      }}
      title="Go to"
      overlayClassName="customer-command-overlay"
      className="customer-command-dialog"
    >
      <label className="customer-command-search">
        <Search aria-hidden="true" />
        <span className="sr-only">Search workspace tabs</span>
        <input
          data-autofocus="true"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search pages..."
        />
      </label>
      <div className="customer-command-list">
        {matchingTabs.map((tab) => (
          <button type="button" key={tab} onClick={() => chooseTab(tab)}>
            <span>{tabLabels[tab]}</span>
            <kbd>Enter</kbd>
          </button>
        ))}
        {!matchingTabs.length && (
          <p className="customer-command-empty" role="status">
            No workspace pages match “{query}”.
          </p>
        )}
      </div>
    </Dialog>
  );
}
