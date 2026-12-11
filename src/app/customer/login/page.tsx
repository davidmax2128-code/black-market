import { Suspense } from "react";
import { CustomerLoginExperience } from "@/components/auth/CustomerLoginExperience";

export default function CustomerLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <CustomerLoginExperience />
    </Suspense>
  );
}
