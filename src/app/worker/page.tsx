import { requirePortalPageAccess } from "@/lib/auth/guards";
import Link from "next/link";
import { PortalShell } from "@/components/portals/PortalShell";
import { WorkerProjectsClient } from "@/components/worker/WorkerProjectsClient";
import { WorkerDashboardSummary } from "@/components/worker/WorkerDashboardSummary";
import { MessageCircle } from "lucide-react";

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
            Available Work and Your Projects
          </h1>
        </div>

        <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#22D3EE]">
              PROJECT ACCESS
            </span>
            <h2 className="font-bold text-[#F8FAFC]">Verified Work Pool</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              {context.role === "WORKER"
                ? "Browse development work only after payment is verified, then claim it to assign it to yourself."
                : "Browse verified development work and assign it to an active Worker."}
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-[#1677FF]">
              PROGRESS TRACKING
            </span>
            <h2 className="font-bold text-[#F8FAFC]">Task-based Progress</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Work through assigned tasks and submit deliverables for Admin
              review. Project progress is calculated from approved tasks.
            </p>
          </div>
          <Link
            href="/worker/messages"
            className="nexora-card nexora-card-hover group rounded-2xl p-6 text-left"
          >
            <MessageCircle className="h-5 w-5 text-[#22D3EE]" />
            <h2 className="mt-3 font-bold text-[#F8FAFC] group-hover:text-[#22D3EE]">
              Project Communication
            </h2>
            <p className="mt-2 text-xs text-[#F8FAFC]/70">
              Message customers only on projects assigned to you. Choose
              customer-visible updates or private team notes.
            </p>
            <span className="mt-4 inline-flex text-xs font-semibold text-[#22D3EE]">
              Open project inbox
            </span>
          </Link>
        </section>

        <section className="space-y-4">
          <h2 className="text-lg font-bold text-[#F8FAFC]">
            Welcome Back, {context.profile.full_name || "Worker"}.
          </h2>
          <WorkerDashboardSummary />
        </section>

        <WorkerProjectsClient
          canClaim={context.role === "WORKER"}
          canAssign={context.role === "SUPER_ADMIN"}
        />

        <section className="nexora-card rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#F8FAFC]/80 mb-3">
            Active Server-Verified Permissions
          </h2>
          <div className="flex flex-wrap gap-2">
            {context.permissions.map((permission) => (
              <span
                key={permission}
                className="rounded-lg border border-white/10 bg-[#070B14] px-2.5 py-1 font-mono text-xs text-[#22D3EE]"
              >
                {permission}
              </span>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
