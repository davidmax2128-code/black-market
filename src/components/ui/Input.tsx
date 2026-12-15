import type { InputHTMLAttributes } from "react";

export function Input({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`min-h-11 w-full rounded-lg border border-white/15 bg-[#070B14] px-3 text-sm text-white placeholder:text-slate-500 focus-visible:border-[#22D3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/30 disabled:opacity-60 ${className}`}
      {...props}
    />
  );
}
