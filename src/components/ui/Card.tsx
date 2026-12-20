import type { HTMLAttributes } from "react";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  interactive?: boolean;
};

export function Card({
  className = "",
  interactive = false,
  ...props
}: CardProps) {
  return (
    <div
      className={`rounded-2xl border border-white/10 bg-[#111111] shadow-[0_24px_70px_rgba(0,0,0,0.28)] ${
        interactive
          ? "transition-[transform,border-color,background-color] duration-200 ease-out hover:-translate-y-1 hover:border-white/20 hover:bg-[#181818]"
          : ""
      } ${className}`}
      {...props}
    />
  );
}
