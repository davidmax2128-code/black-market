import { Suspense } from "react";
import { PortalLoginView } from "@/components/auth/PortalLoginView";

export default function SuperAdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <PortalLoginView portal="SUPER_ADMIN" themeVariant="command" />
    </Suspense>
  );
}
