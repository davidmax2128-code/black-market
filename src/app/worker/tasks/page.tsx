import { WorkerTasksClient } from "@/components/worker/WorkerTasksClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { getAssignedWorkerTasks } from "@/lib/projects/worker-tasks";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function WorkerTasksPage() {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");
  const { tasks, error } = await getAssignedWorkerTasks(context.userId);

  if (error) {
    console.error("Unable to load assigned worker tasks:", error.message);
  }

  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <div className="space-y-7">
        <header className="flex flex-col gap-4 rounded-2xl border border-cyan-300/10 bg-gradient-to-br from-cyan-300/[0.08] via-[#0B1120] to-[#0B1120] p-5 sm:flex-row sm:items-end sm:justify-between sm:p-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
              WORK QUEUE
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              My tasks
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/60">
              Your assigned work, next steps, and deadlines in one place.
            </p>
          </div>
          <Link
            href="/worker"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-white/80 transition hover:border-cyan-300/25 hover:bg-cyan-300/[0.08] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            Workspace overview
          </Link>
        </header>
        <WorkerTasksClient
          initialTasks={tasks ?? []}
          loadError={error ? "Your tasks could not be loaded. Please refresh and try again." : null}
        />
      </div>
    </PortalShell>
  );
}
