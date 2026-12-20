"use client";

import {
  BadgeCheck,
  Ban,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock3,
  LoaderCircle,
  RotateCcw,
} from "lucide-react";
import {
  getCustomerStatusPresentation,
  type CustomerStatusKind,
} from "./workspace-model";

const statusIcons = {
  pending: Clock3,
  processing: LoaderCircle,
  paid: CircleCheck,
  completed: BadgeCheck,
  failed: CircleX,
  cancelled: Ban,
  refunded: RotateCcw,
  unknown: CircleHelp,
} satisfies Record<CustomerStatusKind, typeof Clock3>;

export function StatusBadge({
  status,
  className = "",
}: {
  status: unknown;
  className?: string;
}) {
  const presentation = getCustomerStatusPresentation(status);
  const Icon = statusIcons[presentation.kind];

  return (
    <span
      className={`customer-status-badge ${className}`.trim()}
      data-status={presentation.kind}
    >
      <Icon aria-hidden="true" />
      {presentation.label}
    </span>
  );
}
