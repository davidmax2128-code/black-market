import { WorkerCompletedProjectsClient } from "@/components/worker/WorkerCompletedProjectsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerCompletedProjectsPage() {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");

  return (
    <PortalShell
      portal="WORKER"
      portalTitle="Worker Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-10">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            DELIVERY HISTORY
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#F8FAFC]">
            My completed projects
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-[#F8FAFC]/60">
            Track completion reviews, agreed compensation, and payout-record
            status for projects assigned to you.
          </p>
        </header>
        <WorkerCompletedProjectsClient />
      </main>
    </PortalShell>
  );
}
