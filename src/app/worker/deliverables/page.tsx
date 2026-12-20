import { WorkerDeliverablesClient } from "@/components/worker/WorkerDeliverablesClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerDeliverablesPage() {
  const context = await requirePortalPageAccess("WORKER", "worker:upload_deliverable");
  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <div className="space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">PRIVATE PROJECT FILES</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Deliverables</h1>
        </header>
        <WorkerDeliverablesClient />
      </div>
    </PortalShell>
  );
}
