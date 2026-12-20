"use client";

import { useEffect, useState } from "react";
import { useMotionSafe } from "@/lib/use-motion-safe";

export type ThreeCapability = "full" | "lite" | "none";

export interface CapabilityHints {
  reducedMotion: boolean;
  webglSupported: boolean;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  saveData: boolean;
  averageFrameTimeMs: number;
  isTablet?: boolean;
}

export function is3DEnabled(value: string | undefined = process.env.NEXT_PUBLIC_ENABLE_3D) {
  return value !== "false";
}

export function choose3DCapability(hints: CapabilityHints): ThreeCapability {
  if (
    hints.reducedMotion ||
    !hints.webglSupported ||
    hints.saveData ||
    (hints.hardwareConcurrency !== null && hints.hardwareConcurrency <= 2) ||
    (hints.deviceMemory !== null && hints.deviceMemory <= 2) ||
    hints.averageFrameTimeMs > 45
  ) {
    return "none";
  }

  if (
    hints.isTablet ||
    (hints.hardwareConcurrency !== null && hints.hardwareConcurrency <= 4) ||
    (hints.deviceMemory !== null && hints.deviceMemory <= 4) ||
    hints.averageFrameTimeMs > 22
  ) {
    return "lite";
  }

  return "full";
}

function supportsWebGL(): boolean {
  const canvas = document.createElement("canvas");
  try {
    const context =
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl");
    const supported = Boolean(context);
    if (context) {
      context
        .getExtension("WEBGL_lose_context")
        ?.loseContext();
    }
    return supported;
  } catch {
    return false;
  }
}

function measureFrameTime(sampleCount = 7): Promise<number> {
  return new Promise((resolve) => {
    let previous = 0;
    let samples = 0;
    let totalFrameTime = 0;

    const sample = (timestamp: number) => {
      if (previous > 0) {
        totalFrameTime += timestamp - previous;
      }
      previous = timestamp;
      samples += 1;

      if (samples >= sampleCount) {
        resolve(totalFrameTime / Math.max(sampleCount - 1, 1));
      } else {
        window.requestAnimationFrame(sample);
      }
    };

    window.requestAnimationFrame(sample);
  });
}

export function use3DCapability(): ThreeCapability {
  const { reducedMotion } = useMotionSafe();
  const [capability, setCapability] = useState<ThreeCapability>("none");

  useEffect(() => {
    let active = true;
    if (reducedMotion) {
      setCapability("none");
      return () => {
        active = false;
      };
    }

    const connection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;
    const hardware = navigator as Navigator & { deviceMemory?: number };

    void measureFrameTime().then((averageFrameTimeMs) => {
      if (!active) return;
      const isTablet =
        window.matchMedia("(min-width: 768px) and (max-width: 1024px)").matches;
      setCapability(
        choose3DCapability({
          reducedMotion,
          webglSupported: supportsWebGL(),
          hardwareConcurrency: navigator.hardwareConcurrency || null,
          deviceMemory: hardware.deviceMemory ?? null,
          saveData: connection?.saveData ?? false,
          averageFrameTimeMs,
          isTablet,
        })
      );
    });

    return () => {
      active = false;
    };
  }, [reducedMotion]);

  return capability;
}
