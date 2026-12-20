"use client";

import { SceneCanvas } from "../SceneCanvas";
import type { ThreeCapability } from "../use3DCapability";
import { createLaptopScene } from "./laptop-scene";

const customerLoginScene = createLaptopScene("login");

export default function CustomerLoginScene({
  capability,
}: {
  capability: Exclude<ThreeCapability, "none">;
}) {
  return <SceneCanvas capability={capability} factory={customerLoginScene} />;
}
