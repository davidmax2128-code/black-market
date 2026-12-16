import { FinanceCompletedWorkClient } from "@/components/finance/FinanceCompletedWorkClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function FinanceCompletedWorkPage() {
  const context = await requirePortalPageAccess("FINANCE", "finance:reports");

  return (
    <PortalShell
      portal="FINANCE"
      portalTitle="Finance Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-10">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            FINANCE · PROJECT COMPLETION
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#F8FAFC]">
            Completed work and compensation
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-[#F8FAFC]/60">
            Review approved work, verify customer payment and agreed worker compensation,
            then prepare payout records for separate Super Admin approval.
          </p>
        </header>
        <FinanceCompletedWorkClient />
      </main>
    </PortalShell>
  );
}
