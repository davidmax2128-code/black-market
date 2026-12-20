export const MOTION_TOKENS = {
  duration: {
    instant: 0,
    micro: 0.16,
    fast: 0.18,
    standard: 0.22,
    base: 0.28,
    reveal: 0.55,
    hero: 0.65,
    cinematic: 0.7,
    gsapReveal: 0.85,
  },
  easing: {
    standard: [0.22, 1, 0.36, 1] as const,
  },
  spring: {
    card: { type: "spring", stiffness: 240, damping: 22 } as const,
  },
  stagger: {
    compact: 0.035,
    relaxed: 0.1,
  },
  gsap: {
    ease: "power3.out",
  },
} as const;

export type MotionMode = "full" | "reduced" | "off";

export function isMotionMode(value: string | null): value is MotionMode {
  return value === "full" || value === "reduced" || value === "off";
}

export function resolveMotionMode(
  userPreference: MotionMode | null,
  systemPreference: boolean | null | undefined
): MotionMode {
  if (userPreference) return userPreference;
  return systemPreference === false ? "full" : "reduced";
}

export function shouldReduceMotion(
  systemPreference: boolean | null | undefined,
  userPaused: boolean
) {
  return systemPreference !== false || userPaused;
}
