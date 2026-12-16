import { ContactInquiryInbox } from "@/components/portals/ContactInquiryInbox";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerInquiriesPage() {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");
  return (
    <PortalShell
      portal="WORKER"
      portalTitle="Worker Portal · Contact inquiries"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
            CUSTOMER CONTACT
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white sm:text-3xl">Assigned inquiries</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Respond to inquiries assigned to you. Your reply is saved in this thread and emailed to the customer.
          </p>
        </header>
        <ContactInquiryInbox mode="worker" />
      </main>
    </PortalShell>
  );
}
