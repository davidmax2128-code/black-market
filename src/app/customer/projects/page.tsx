import { PortalShell } from "@/components/portals/PortalShell";
import { CustomerProjectsPanel } from "@/components/customer/CustomerProjectsPanel";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function CustomerProjectsPage() {
  const context = await requirePortalPageAccess("CUSTOMER", "customer:orders");
  return (
    <PortalShell portal="CUSTOMER" portalTitle="Customer Workspace" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <div className="space-y-5">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">PROJECT DELIVERY</p>
          <h1 className="mt-1 text-2xl font-bold text-white">My projects</h1>
        </header>
        <CustomerProjectsPanel />
      </div>
    </PortalShell>
  );
}
