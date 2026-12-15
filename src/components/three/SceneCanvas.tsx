"use client";

import { useEffect, useRef, useState } from "react";
import type { BufferGeometry, Material, Texture } from "three";
import type { ThreeCapability } from "./use3DCapability";
import type { SceneController, SceneFactory } from "./scene-types";
import { SceneStaticFallback } from "./SceneStaticFallback";

interface SceneCanvasProps {
  capability: Exclude<ThreeCapability, "none">;
  factory: SceneFactory;
}

function disposeScene(
  THREE: typeof import("three"),
  scene: SceneController["scene"]
) {
  const geometries = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();

  scene.traverse((object) => {
    if ("geometry" in object && object.geometry instanceof THREE.BufferGeometry) {
      geometries.add(object.geometry);
    }

    if (!("material" in object) || !object.material) return;
    const objectMaterials = Array.isArray(object.material)
      ? object.material
      : [object.material];
    for (const material of objectMaterials) {
      if (!material || typeof material !== "object" || !("dispose" in material)) {
        continue;
      }
      const typedMaterial = material as Material;
      materials.add(typedMaterial);
      for (const value of Object.values(typedMaterial)) {
        if (
          value &&
          typeof value === "object" &&
          "isTexture" in value &&
          value.isTexture
        ) {
          textures.add(value as Texture);
        }
      }
    }
  });

  textures.forEach((texture) => texture.dispose());
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export function SceneCanvas({ capability, factory }: SceneCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
    const host = hostRef.current;
    const canvasElement = canvasRef.current;
    if (!host || !canvasElement) return;
    const canvas: HTMLCanvasElement = canvasElement;

    const surface = host.parentElement ?? host;
    const cleanups: Array<() => void> = [];
    let disposed = false;
    let inViewport = !("IntersectionObserver" in window);
    let pageVisible = document.visibilityState === "visible";
    let contextLost = false;
    let renderFailed = false;
    let started = false;
    let frame = 0;
    let lastFrameTime = 0;
    let startTime = 0;
    let dirty = true;
    let hasRendered = false;
    let renderer: import("three").WebGLRenderer | undefined;
    let controller: SceneController | undefined;
    let gsapContext: { revert: () => void } | undefined;
    let resizeObserver: ResizeObserver | undefined;
    let intersectionObserver: IntersectionObserver | undefined;
    let threeModule: typeof import("three") | undefined;

    const active = () =>
      !disposed &&
      inViewport &&
      pageVisible &&
      !contextLost &&
      !renderFailed;

    const removeFrame = () => {
      if (!frame) return;
      window.cancelAnimationFrame(frame);
      frame = 0;
    };

    const draw = (timestamp: number) => {
      frame = 0;
      if (!active() || !renderer || !controller) return;

      const frameInterval = capability === "lite" ? 1000 / 30 : 1000 / 60;
      if (timestamp - lastFrameTime < frameInterval) {
        frame = window.requestAnimationFrame(draw);
        return;
      }

      lastFrameTime = timestamp;
      dirty = false;
      try {
        controller.update((timestamp - startTime) / 1000);
        renderer.render(controller.scene, controller.camera);
      } catch (error) {
        renderFailed = true;
        console.error("The 3D scene stopped rendering.", error);
        setReady(false);
        removeFrame();
        return;
      }
      if (!hasRendered) {
        hasRendered = true;
        setReady(true);
      }

      if (controller.animate || dirty) {
        frame = window.requestAnimationFrame(draw);
      }
    };

    const requestDraw = () => {
      dirty = true;
      if (active() && !frame) {
        frame = window.requestAnimationFrame(draw);
      }
    };

    const refresh = () => {
      if (!active()) {
        removeFrame();
        return;
      }
      if (!started) {
        started = true;
        void initialize();
      } else {
        requestDraw();
      }
    };

    const listen = (
      target: EventTarget,
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions
    ) => {
      target.addEventListener(type, listener, options);
      cleanups.push(() => target.removeEventListener(type, listener, options));
    };

    const resize = () => {
      if (!renderer) return;
      const width = Math.max(surface.clientWidth, 1);
      const height = Math.max(surface.clientHeight, 1);
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      const pixelRatioCap =
        capability === "lite" || mobile ? 1.25 : 1.5;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatioCap));
      renderer.setSize(width, height, false);
      controller?.resize?.(width, height);
      requestDraw();
    };

    async function initialize() {
      try {
        const [THREE, gsapModule] = await Promise.all([
          import("three"),
          import("gsap"),
        ]);
        if (disposed || !active()) {
          started = false;
          return;
        }

        threeModule = THREE;
        renderer = new THREE.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: capability === "full",
          powerPreference:
            capability === "full" ? "high-performance" : "low-power",
        });
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;

        const scope = {
          capability,
          host: surface,
          invalidate: requestDraw,
          listen,
        };
        gsapContext = gsapModule.gsap.context(() => {
          controller = factory(THREE, scope);
        }, surface);

        if (!controller) {
          throw new Error("Scene factory did not return a scene controller.");
        }

        startTime = performance.now();
        resize();
        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(resize);
          resizeObserver.observe(surface);
        }

        const onContextLost = (event: Event) => {
          event.preventDefault();
          contextLost = true;
          hasRendered = false;
          setReady(false);
          removeFrame();
        };
        const onContextRestored = () => {
          contextLost = false;
          renderer?.resetState();
          requestDraw();
        };
        listen(canvas, "webglcontextlost", onContextLost);
        listen(canvas, "webglcontextrestored", onContextRestored);
        refresh();
      } catch (error) {
        console.error("Unable to initialize the 3D scene.", error);
        renderFailed = true;
        gsapContext?.revert();
        controller?.dispose?.();
        if (controller && threeModule) {
          disposeScene(threeModule, controller.scene);
        }
        cleanups.splice(0).forEach((cleanup) => cleanup());
        resizeObserver?.disconnect();
        intersectionObserver?.disconnect();
        renderer?.dispose();
        renderer?.forceContextLoss();
        renderer = undefined;
        controller = undefined;
        setReady(false);
      }
    }

    const onVisibilityChange = () => {
      pageVisible = document.visibilityState === "visible";
      refresh();
    };
    listen(document, "visibilitychange", onVisibilityChange);
    listen(window, "resize", resize);

    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        ([entry]) => {
          inViewport = Boolean(entry?.isIntersecting);
          refresh();
        },
        { rootMargin: "0px" }
      );
      intersectionObserver.observe(host);
    }

    refresh();

    return () => {
      disposed = true;
      removeFrame();
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
      gsapContext?.revert();
      controller?.dispose?.();
      if (controller && threeModule) {
        disposeScene(threeModule, controller.scene);
      }
      cleanups.splice(0).forEach((cleanup) => cleanup());
      renderer?.dispose();
      renderer?.forceContextLoss();
    };
  }, [capability, factory]);

  return (
    <div
      ref={hostRef}
      className="pointer-events-none absolute inset-0"
      aria-hidden="true"
    >
      {!ready && (
        <SceneStaticFallback />
      )}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        aria-hidden="true"
        tabIndex={-1}
      />
    </div>
  );
}
