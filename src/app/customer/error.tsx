"use client";

import { PortalRouteError } from "@/components/portals/PortalRouteFallback";

export default function CustomerError({ reset }: { error: Error; reset: () => void }) {
  return <PortalRouteError portal="CUSTOMER" reset={reset} />;
}
