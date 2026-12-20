"use client";

import { SceneCanvas } from "../SceneCanvas";
import type { ThreeCapability } from "../use3DCapability";
import { createLaptopScene } from "./laptop-scene";

const customerLaptopScene = createLaptopScene("customer");

export default function CustomerPortalSceneLayer({
  capability,
}: {
  capability: Exclude<ThreeCapability, "none">;
}) {
  return (
    <SceneCanvas
      capability={capability}
      factory={customerLaptopScene}
    />
  );
}
