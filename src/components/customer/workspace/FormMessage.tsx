"use client";

import { motion } from "framer-motion";
import { AlertTriangle, Check } from "lucide-react";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";

export function FormMessage({
  message,
  isError = false,
}: {
  message: string | null;
  isError?: boolean;
}) {
  const { reducedMotion: reduceMotion } = useMotionSafe();
  if (!message) return null;
  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion
          ? MOTION_TOKENS.duration.instant
          : MOTION_TOKENS.duration.base,
        ease: MOTION_TOKENS.easing.standard,
      }}
      className="customer-toast"
      data-state={isError ? "error" : "success"}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      {isError ? (
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Check className="h-4 w-4" aria-hidden="true" />
      )}
      {message}
    </motion.div>
  );
}
