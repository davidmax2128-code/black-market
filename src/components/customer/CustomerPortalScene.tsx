"use client";

import dynamic from "next/dynamic";
import { SceneStaticFallback } from "@/components/three/SceneStaticFallback";
import {
  is3DEnabled,
  use3DCapability,
} from "@/components/three/use3DCapability";

const CustomerPortalSceneLayer = dynamic(
  () => import("@/components/three/scenes/CustomerPortalSceneLayer"),
  {
    ssr: false,
    loading: () => <SceneStaticFallback />,
  }
);

function EnabledCustomerPortalScene() {
  const capability = use3DCapability();
  if (capability === "none") return <SceneStaticFallback />;
  return <CustomerPortalSceneLayer capability={capability} />;
}

export function CustomerPortalScene() {
  if (!is3DEnabled()) return <SceneStaticFallback />;
  return <EnabledCustomerPortalScene />;
}
