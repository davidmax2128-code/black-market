import { AdminProjectsClient } from "@/components/admin/AdminProjectsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminProjectsPage() {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "projects:assign");
  return (
    <PortalShell portal="SUPER_ADMIN" portalTitle="Super Admin Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <div className="space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">DELIVERY OPERATIONS</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Projects and fulfilment</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Only development orders with a Finance-verified direct payment enter this queue.
            Review work and customer-visible updates before publishing them. Compensation decisions are restricted to Super Admin.
          </p>
        </header>
        <AdminProjectsClient canSetCompensation={context.role === "SUPER_ADMIN"} />
      </div>
    </PortalShell>
  );
}
