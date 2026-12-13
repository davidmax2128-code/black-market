import { Suspense } from "react";
import { FinancePasskeyFlow } from "@/components/auth/FinancePasskeyFlow";

export default function FinancePasskeyVerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <FinancePasskeyFlow mode="verify" />
    </Suspense>
  );
}
