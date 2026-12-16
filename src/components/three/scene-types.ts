import type { Camera, Scene } from "three";
import type { ThreeCapability } from "./use3DCapability";

export interface SceneScope {
  capability: Exclude<ThreeCapability, "none">;
  host: HTMLElement;
  invalidate: () => void;
  listen: (
    target: EventTarget,
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions
  ) => void;
}

export interface SceneController {
  scene: Scene;
  camera: Camera;
  animate: boolean;
  update: (elapsedSeconds: number) => void;
  resize?: (width: number, height: number) => void;
  dispose?: () => void;
}

export type SceneFactory = (
  THREE: typeof import("three"),
  scope: SceneScope
) => SceneController;
