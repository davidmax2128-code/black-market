import { Suspense } from "react";
import {
  FinancePasskeyFlow,
  FinancePasskeyLoading,
} from "@/components/auth/FinancePasskeyFlow";

export const dynamic = "force-dynamic";

export default function FinancePasskeyEnrollPage() {
  return (
    <Suspense fallback={<FinancePasskeyLoading />}>
      <FinancePasskeyFlow mode="enroll" />
    </Suspense>
  );
}
