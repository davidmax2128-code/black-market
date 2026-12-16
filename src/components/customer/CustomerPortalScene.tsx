"use client";

import dynamic from "next/dynamic";
import { SceneStaticFallback } from "@/components/three/SceneStaticFallback";
import { use3DCapability } from "@/components/three/use3DCapability";

const CustomerPortalSceneLayer = dynamic(
  () => import("@/components/three/scenes/CustomerPortalSceneLayer"),
  {
    ssr: false,
    loading: () => <SceneStaticFallback />,
  }
);

export function CustomerPortalScene() {
  const capability = use3DCapability();
  if (capability === "none") return <SceneStaticFallback />;
  return <CustomerPortalSceneLayer capability={capability} />;
}
