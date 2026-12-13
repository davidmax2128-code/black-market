import { PortalShell } from "@/components/portals/PortalShell";
import { WorkerMessagesClient } from "@/components/worker/WorkerMessagesClient";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerProjectMessagesPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");
  const { projectId } = await params;
  return (
    <PortalShell
      portal="WORKER"
      portalTitle="Worker Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
            PROJECT COMMUNICATION
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Project conversation</h1>
        </header>
        <WorkerMessagesClient
          currentUserId={context.userId}
          initialProjectId={projectId}
        />
      </div>
    </PortalShell>
  );
}
