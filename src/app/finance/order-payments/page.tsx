import { FinanceOrderPaymentsClient } from "@/components/finance/FinanceOrderPaymentsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function FinanceOrderPaymentsPage() {
  const context = await requirePortalPageAccess("FINANCE", "portal:finance");
  return (
    <PortalShell
      portal="FINANCE"
      portalTitle="Finance · Payment verification"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-10">
        <FinanceOrderPaymentsClient />
      </main>
    </PortalShell>
  );
}
