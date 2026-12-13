import { PortalShell } from "@/components/portals/PortalShell";
import { CustomerMessagesClient } from "@/components/customer/CustomerMessagesClient";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function CustomerProjectMessagesPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const context = await requirePortalPageAccess("CUSTOMER", "customer:orders");
  const { projectId } = await params;
  return (
    <PortalShell
      portal="CUSTOMER"
      portalTitle="Customer Workspace"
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
        <CustomerMessagesClient
          currentUserId={context.userId}
          initialProjectId={projectId}
        />
      </div>
    </PortalShell>
  );
}
