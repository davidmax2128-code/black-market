import { PortalLoginForm } from "@/components/auth/PortalLoginView";

type FinanceLoginSearchParams = {
  reason?: string | string[];
  invite?: string | string[];
};

function firstSearchParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function FinanceLoginPage({
  searchParams,
}: {
  searchParams: Promise<FinanceLoginSearchParams>;
}) {
  const params = await searchParams;

  return (
    <PortalLoginForm
      portal="FINANCE"
      themeVariant="ledger"
      reasonKey={firstSearchParam(params.reason)}
      inviteToken={firstSearchParam(params.invite) || undefined}
    />
  );
}
