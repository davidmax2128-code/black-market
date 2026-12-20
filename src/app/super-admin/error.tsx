"use client";

import { PortalRouteError } from "@/components/portals/PortalRouteFallback";

export default function SuperAdminError({ reset }: { error: Error; reset: () => void }) {
  return <PortalRouteError portal="SUPER ADMIN" reset={reset} />;
}
