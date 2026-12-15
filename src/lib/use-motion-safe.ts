"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useReducedMotion } from "framer-motion";
import { shouldReduceMotion } from "@/lib/motion";

const STORAGE_KEY = "nexora-pause-animations";
const CHANGE_EVENT = "nexora:motion-preference-change";
let inMemoryPreference = false;

function getPausedPreference() {
  if (typeof window === "undefined") return false;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored !== null) return stored === "true";
  } catch {
    return inMemoryPreference;
  }
  return inMemoryPreference;
}

function subscribeToPreference(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useMotionSafe() {
  const preference = useReducedMotion();
  const pauseAnimations = useSyncExternalStore(
    subscribeToPreference,
    getPausedPreference,
    () => false
  );
  const reducedMotion = shouldReduceMotion(preference, pauseAnimations);

  useEffect(() => {
    document.documentElement.dataset.motionPaused = String(pauseAnimations);
  }, [pauseAnimations]);

  const setPauseAnimations = useCallback((paused: boolean) => {
    inMemoryPreference = paused;
    document.documentElement.dataset.motionPaused = String(paused);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(paused));
    } catch (error) {
      console.warn("Unable to persist the animation preference.", error);
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return {
    reducedMotion,
    motionEnabled: !reducedMotion,
    pauseAnimations,
    setPauseAnimations,
  };
}
