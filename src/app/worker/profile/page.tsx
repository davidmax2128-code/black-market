import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { WorkerProfileClient } from "@/components/worker/WorkerProfileClient";

export const dynamic = "force-dynamic";

export default async function WorkerProfilePage() {
  const context = await requirePortalPageAccess("WORKER", "portal:worker", {
    allowIncompleteWorkerContact: true,
  });

  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <WorkerProfileClient />
    </PortalShell>
  );
}
