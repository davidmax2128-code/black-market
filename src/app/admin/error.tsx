"use client";

import { PortalRouteError } from "@/components/portals/PortalRouteFallback";

export default function AdminError({ reset }: { error: Error; reset: () => void }) {
  return <PortalRouteError portal="SUPER_ADMIN" reset={reset} />;
}
