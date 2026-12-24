"use client";

import Link from "next/link";
import {
  Activity,
  Bell,
  Headphones,
  HeartHandshake,
  MessageCircle,
  Package,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { CustomerCommandPaletteTrigger } from "@/components/customer/CustomerCommandPaletteTrigger";
import { PwaInstallButton } from "@/components/pwa/PwaInstallButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Dialog } from "@/components/ui/Dialog";
import type { CustomerWorkspaceTab } from "@/lib/customer/navigation";
import type { AalLevel } from "@/lib/types/auth";

export function CustomerMoreSheet({
  aal,
  pauseAnimations,
  onClose,
  onOpenCommandPalette,
  onSelectTab,
  onToggleMotion,
}: {
  aal: AalLevel;
  pauseAnimations: boolean;
  onClose: () => void;
  onOpenCommandPalette: () => void;
  onSelectTab: (tab: CustomerWorkspaceTab) => void;
  onToggleMotion: () => void;
}) {
  const tabs = [
    { tab: "projects", label: "Projects", icon: Package },
    { tab: "invoices", label: "Purchase history", icon: ReceiptText },
    { tab: "profile", label: "Profile", icon: UserRound },
    { tab: "settings", label: "Settings", icon: Settings },
    { tab: "notifications", label: "Notifications", icon: Bell },
    { tab: "support", label: "Support", icon: Headphones },
    { tab: "feedback", label: "Feedback", icon: HeartHandshake },
  ] as const;
  const motionLabel = pauseAnimations ? "Resume animations" : "Pause animations";

  return (
    <Dialog
      open
      id="customer-more-sheet"
      onClose={onClose}
      title="More workspace"
      overlayClassName="customer-more-sheet-overlay"
      className="customer-more-sheet"
    >
      <div className="customer-more-sheet-controls">
        <span
          className="customer-security-badge"
          title={
            aal === "aal2"
              ? "Your session has completed multi-factor verification."
              : "Your session is authenticated, but has not completed multi-factor verification."
          }
        >
          <ShieldCheck aria-hidden="true" />
          <span>
            Security: {aal === "aal2" ? "Enhanced" : "Standard"}
          </span>
        </span>
        <ThemeToggle />
        <PwaInstallButton />
        <CustomerCommandPaletteTrigger
          onClick={() => {
            onClose();
            onOpenCommandPalette();
          }}
        />
        <button
          type="button"
          className="customer-motion-toggle"
          aria-label={motionLabel}
          aria-pressed={pauseAnimations}
          title={motionLabel}
          data-tooltip={motionLabel}
          onClick={onToggleMotion}
        >
          <Activity aria-hidden="true" />
          <span>Motion</span>
        </button>
      </div>
      <div className="customer-more-sheet-list">
        {tabs.map(({ tab, label, icon: Icon }) => (
          <button
            type="button"
            key={tab}
            onClick={() => onSelectTab(tab)}
          >
            <Icon aria-hidden="true" />
            {label}
          </button>
        ))}
        <Link
          href="/customer/messages"
          onClick={onClose}
          className="customer-more-sheet-link"
        >
          <MessageCircle aria-hidden="true" />
          Project messages
        </Link>
      </div>
    </Dialog>
  );
}
