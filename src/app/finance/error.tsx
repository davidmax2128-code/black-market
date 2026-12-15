"use client";

import { PortalRouteError } from "@/components/portals/PortalRouteFallback";

export default function FinanceError({ reset }: { error: Error; reset: () => void }) {
  return <PortalRouteError portal="FINANCE" reset={reset} />;
}
