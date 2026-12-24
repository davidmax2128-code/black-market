"use client";

import { ArrowRight } from "lucide-react";
import { useOpenPublicSupport } from "@/components/public/PublicSiteShell";

interface PublicSupportButtonProps {
  className: string;
  label: string;
}

export function PublicSupportButton({
  className,
  label,
}: PublicSupportButtonProps) {
  const openSupport = useOpenPublicSupport();

  return (
    <button
      type="button"
      className={className}
      onClick={() => openSupport()}
    >
      {label} <ArrowRight aria-hidden="true" />
    </button>
  );
}
