import { describe, expect, it } from "vitest";
import {
  choose3DCapability,
  is3DEnabled,
  type CapabilityHints,
} from "@/components/three/use3DCapability";

const capableDevice: CapabilityHints = {
  reducedMotion: false,
  webglSupported: true,
  hardwareConcurrency: 8,
  deviceMemory: 8,
  saveData: false,
  averageFrameTimeMs: 16,
};

describe("3D capability selection", () => {
  it("supports disabling the 3D layer through the public environment switch", () => {
    expect(is3DEnabled("false")).toBe(false);
    expect(is3DEnabled("true")).toBe(true);
    expect(is3DEnabled(undefined)).toBe(true);
  });

  it("uses a static fallback when motion is reduced or WebGL is unavailable", () => {
    expect(choose3DCapability({ ...capableDevice, reducedMotion: true })).toBe(
      "none"
    );
    expect(choose3DCapability({ ...capableDevice, webglSupported: false })).toBe(
      "none"
    );
    expect(
      choose3DCapability({ ...capableDevice, averageFrameTimeMs: 50 })
    ).toBe("none");
    expect(choose3DCapability({ ...capableDevice, saveData: true })).toBe("none");
    expect(
      choose3DCapability({ ...capableDevice, hardwareConcurrency: 2 })
    ).toBe("none");
    expect(
      choose3DCapability({ ...capableDevice, deviceMemory: 2 })
    ).toBe("none");
  });

  it("selects lite mode on constrained devices and full mode when resources allow", () => {
    expect(
      choose3DCapability({ ...capableDevice, hardwareConcurrency: 4 })
    ).toBe("lite");
    expect(
      choose3DCapability({ ...capableDevice, averageFrameTimeMs: 25 })
    ).toBe("lite");
    expect(
      choose3DCapability({ ...capableDevice, isTablet: true })
    ).toBe("lite");
    expect(choose3DCapability(capableDevice)).toBe("full");
  });
});
