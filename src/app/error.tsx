"use client";

import { PortalRouteError } from "@/components/portals/PortalRouteFallback";

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PortalRouteError portal="Black Market" reset={reset} />;
}
