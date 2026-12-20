"use client";

import { useEffect, useMemo, useState } from "react";
import { Command, Search } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import {
  customerWorkspaceTabs,
  type CustomerWorkspaceTab,
} from "@/lib/customer/navigation";

const tabLabels: Record<CustomerWorkspaceTab, string> = {
  dashboard: "Dashboard",
  wallet: "Wallet",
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
}: {
  onSelectTab: (tab: CustomerWorkspaceTab) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen(true);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const matchingTabs = useMemo(
    () =>
      customerWorkspaceTabs.filter((tab) =>
        tabLabels[tab].toLowerCase().includes(query.trim().toLowerCase())
      ),
    [query]
  );

  function chooseTab(tab: CustomerWorkspaceTab) {
    setOpen(false);
    setQuery("");
    onSelectTab(tab);
  }

  return (
    <>
      <button
        type="button"
        className="customer-command-trigger"
        aria-label="Open command palette"
        title="Jump to a workspace tab (Ctrl or Command + K)"
        onClick={() => setOpen(true)}
      >
        <Command aria-hidden="true" />
        <span>Jump to</span>
        <kbd>⌘K</kbd>
      </button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          setQuery("");
        }}
        title="Go to"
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
            <button
              type="button"
              key={tab}
              onClick={() => chooseTab(tab)}
            >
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
    </>
  );
}
