import { WorkerNotificationsClient } from "@/components/worker/WorkerNotificationsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerNotificationsPage() {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");
  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <div className="space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">WORKSPACE ALERTS</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Notifications</h1>
        </header>
        <WorkerNotificationsClient />
      </div>
    </PortalShell>
  );
}
