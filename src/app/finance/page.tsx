import { FinanceDashboard } from "@/components/finance/FinanceDashboard";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function FinancePortalPage() {
  const context = await requirePortalPageAccess("FINANCE", "portal:finance");

  return (
    <PortalShell
      portal="FINANCE"
      portalTitle="Finance Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl p-6 sm:p-10">
        <div className="mb-5 text-xs text-[#F8FAFC]/45">
          Signed in as {context.email} · {context.aal.toUpperCase()} session
        </div>
        <FinanceDashboard />
      </main>
    </PortalShell>
  );
}
