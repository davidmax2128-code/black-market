import { SupportTicketInbox } from "@/components/portals/SupportTicketInbox";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerSupportPage() {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");
  return (
    <PortalShell
      portal="WORKER"
      portalTitle="Worker Portal · Customer support"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-white/45">
            CUSTOMER CARE
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Assigned support tickets</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Reply to customers from your assigned support queue. Replies appear in the customer portal.
          </p>
        </header>
        <SupportTicketInbox mode="worker" />
      </div>
    </PortalShell>
  );
}
