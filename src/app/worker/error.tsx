"use client";

import { PortalRouteError } from "@/components/portals/PortalRouteFallback";

export default function WorkerError({ reset }: { error: Error; reset: () => void }) {
  return <PortalRouteError portal="WORKER" reset={reset} />;
}
