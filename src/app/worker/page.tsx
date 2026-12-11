import { Briefcase, FileUp, Lock } from "lucide-react";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { PortalShell } from "@/components/portals/PortalShell";

export const dynamic = "force-dynamic";

export default async function WorkerPortalPage() {
  const context = await requirePortalPageAccess("WORKER", "portal:worker");

  return (
    <PortalShell
      portal="WORKER"
      portalTitle="Worker Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            STUDIO DELIVERY
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] mt-1">
            Your Assigned Projects and Tasks
          </h1>
        </div>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Briefcase className="h-5 w-5 text-[#22D3EE]" />
            <h2 className="font-bold text-[#F8FAFC]">Assigned Briefs Only</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Row Level Security limits visibility exclusively to projects where{" "}
              <code>assigned_worker_id</code> matches your verified user ID.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <FileUp className="h-5 w-5 text-[#1677FF]" />
            <h2 className="font-bold text-[#F8FAFC]">Deliverable Uploads</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Update task progress, submit deliverables, and track review
              deadlines via <code>/api/portals/worker/projects</code>.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Lock className="h-5 w-5 text-[#8B5CF6]" />
            <h2 className="font-bold text-[#F8FAFC]">Strict Data Isolation</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Other workers&apos; assignments, Finance ledgers, HR records, and
              broad customer directories are inaccessible.
            </p>
          </div>
        </section>

        <section className="nexora-card rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#F8FAFC]/80 mb-3">
            Active Server-Verified Permissions
          </h2>
          <div className="flex flex-wrap gap-2">
            {context.permissions.map((perm) => (
              <span
                key={perm}
                className="rounded-lg border border-white/10 bg-[#070B14] px-2.5 py-1 font-mono text-xs text-[#22D3EE]"
              >
                {perm}
              </span>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
