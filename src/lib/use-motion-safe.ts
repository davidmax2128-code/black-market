"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  isMotionMode,
  resolveMotionMode,
  type MotionMode,
} from "@/lib/motion";

const STORAGE_KEY = "nexora-motion-mode";
const LEGACY_STORAGE_KEY = "nexora-pause-animations";
const CHANGE_EVENT = "nexora:motion-preference-change";
let inMemoryPreference: MotionMode | null = null;

function getSystemPreference(): boolean | null {
  if (typeof window === "undefined" || !window.matchMedia) return null;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function getMotionMode(): MotionMode {
  if (typeof window === "undefined") return "reduced";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isMotionMode(stored)) return stored;
    if (window.localStorage.getItem(LEGACY_STORAGE_KEY) === "true") return "off";
  } catch {
    return (
      inMemoryPreference ??
      resolveMotionMode(null, getSystemPreference())
    );
  }
  return (
    inMemoryPreference ??
    resolveMotionMode(null, getSystemPreference())
  );
}

function subscribeToPreference(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  mediaQuery?.addEventListener?.("change", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
    mediaQuery?.removeEventListener?.("change", onChange);
  };
}

export function useMotionSafe() {
  const motionMode = useSyncExternalStore(
    subscribeToPreference,
    getMotionMode,
    () => "reduced" as const
  );
  const reducedMotion = motionMode !== "full";
  const pauseAnimations = motionMode === "off";

  useEffect(() => {
    document.documentElement.dataset.motionMode = motionMode;
    document.documentElement.dataset.motionPaused = String(pauseAnimations);
  }, [motionMode, pauseAnimations]);

  const setMotionMode = useCallback((mode: MotionMode) => {
    inMemoryPreference = mode;
    document.documentElement.dataset.motionMode = mode;
    document.documentElement.dataset.motionPaused = String(mode === "off");
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
      window.localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch (error) {
      console.warn("Unable to persist the motion preference.", error);
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const setPauseAnimations = useCallback(
    (paused: boolean) => setMotionMode(paused ? "off" : "full"),
    [setMotionMode]
  );
  const triggerHaptic = useCallback(() => {
    if (
      motionMode !== "full" ||
      typeof navigator === "undefined" ||
      !navigator.vibrate ||
      navigator.maxTouchPoints < 1
    ) {
      return;
    }
    navigator.vibrate(10);
  }, [motionMode]);

  return {
    motionMode,
    setMotionMode,
    reducedMotion,
    motionEnabled: motionMode !== "off",
    pauseAnimations,
    setPauseAnimations,
    triggerHaptic,
  };
}
