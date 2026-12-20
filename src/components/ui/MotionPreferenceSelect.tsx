"use client";

import { Select } from "@/components/ui/Select";
import { isMotionMode } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";

export function MotionPreferenceSelect({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const { motionMode, setMotionMode } = useMotionSafe();

  return (
    <label
      className={
        compact
          ? "customer-motion-setting customer-motion-setting-compact"
          : "customer-motion-setting"
      }
      htmlFor={id}
    >
      <span>Motion</span>
      <Select
        id={id}
        aria-label="Motion preference"
        value={motionMode}
        onChange={(event) => {
          if (isMotionMode(event.target.value)) {
            setMotionMode(event.target.value);
          }
        }}
        className="customer-motion-setting-select"
      >
        <option value="full">Full</option>
        <option value="reduced">Reduced</option>
        <option value="off">Off</option>
      </Select>
    </label>
  );
}
