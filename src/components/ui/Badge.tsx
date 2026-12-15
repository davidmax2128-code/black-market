import type { HTMLAttributes } from "react";

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: "neutral" | "info" | "success" | "warning" | "danger";
};

const tones: Record<NonNullable<BadgeProps["tone"]>, string> = {
  neutral: "border-white/15 bg-white/[0.05] text-slate-300",
  info: "border-cyan-300/25 bg-cyan-300/[0.08] text-cyan-100",
  success: "border-emerald-300/25 bg-emerald-300/[0.08] text-emerald-100",
  warning: "border-amber-300/25 bg-amber-300/[0.08] text-amber-100",
  danger: "border-red-300/25 bg-red-300/[0.08] text-red-100",
};

export function Badge({
  className = "",
  tone = "neutral",
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${tones[tone]} ${className}`}
      {...props}
    />
  );
}
