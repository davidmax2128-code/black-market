import type { InputHTMLAttributes } from "react";

export function Input({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`min-h-11 w-full rounded-lg border border-white/10 bg-[#050505] px-3 text-sm text-white placeholder:text-zinc-600 focus-visible:border-white/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/10 disabled:opacity-60 ${className}`}
      {...props}
    />
  );
}
