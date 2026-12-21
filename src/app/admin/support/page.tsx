import { SupportTicketInbox } from "@/components/portals/SupportTicketInbox";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminSupportPage() {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "enquiries:manage");
  return (
    <PortalShell
      portal="SUPER_ADMIN"
      portalTitle="Customer support"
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
          <h1 className="mt-1 text-2xl font-bold text-white">Support tickets</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Assign a ticket to an active Worker and keep customer replies in one shared thread.
          </p>
        </header>
        <SupportTicketInbox mode="admin" />
      </div>
    </PortalShell>
  );
}
