"use client";

import { Command } from "lucide-react";

export function CustomerCommandPaletteTrigger({
  onClick,
}: {
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="customer-command-trigger"
      aria-label="Jump to a workspace tab"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      title="Jump to a workspace tab (Ctrl or Command + K)"
      onClick={onClick}
    >
      <Command aria-hidden="true" />
      <span>Jump to</span>
      <kbd>Ctrl/⌘K</kbd>
    </button>
  );
}
