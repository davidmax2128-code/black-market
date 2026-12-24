import { FinanceOrderCancellationsClient } from "@/components/finance/FinanceOrderCancellationsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function FinanceOrderCancellationsPage() {
  const context = await requirePortalPageAccess("FINANCE", "portal:finance");
  return (
    <PortalShell
      portal="FINANCE"
      portalTitle="Finance · Order cancellations"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-10">
        <FinanceOrderCancellationsClient />
      </main>
    </PortalShell>
  );
}
