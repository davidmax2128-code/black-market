import type { SelectHTMLAttributes } from "react";

export function Select({
  className = "",
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`min-h-11 w-full rounded-lg border border-white/15 bg-[#070B14] px-3 text-sm text-white focus-visible:border-[#22D3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/30 disabled:opacity-60 ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}
