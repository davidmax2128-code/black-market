import { AdminProjectsClient } from "@/components/admin/AdminProjectsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminCommunicationsPage() {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "projects:assign");
  return (
    <PortalShell
      portal="SUPER_ADMIN"
      portalTitle="Super Admin · Project Communications"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
            PROJECT OVERSIGHT
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white">Project communications</h1>
          <p className="mt-2 max-w-3xl text-sm text-white/60">
            Review project conversations, contact authorized participants, and supervise customer-facing updates.
            Internal team discussions remain private from customers.
          </p>
        </header>
        <AdminProjectsClient />
      </div>
    </PortalShell>
  );
}
