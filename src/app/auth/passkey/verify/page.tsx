import { Suspense } from "react";
import {
  FinancePasskeyFlow,
  FinancePasskeyLoading,
} from "@/components/auth/FinancePasskeyFlow";

export const dynamic = "force-dynamic";

export default function FinancePasskeyVerifyPage() {
  return (
    <Suspense fallback={<FinancePasskeyLoading />}>
      <FinancePasskeyFlow mode="verify" />
    </Suspense>
  );
}
