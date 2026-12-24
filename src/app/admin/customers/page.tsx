import { CustomerDirectoryClient } from "@/components/admin/CustomerDirectoryClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage() {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "portal:security");
  return (
    <PortalShell
      portal="SUPER_ADMIN"
      portalTitle="Super Admin · Customer directory"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-10">
        <CustomerDirectoryClient />
      </main>
    </PortalShell>
  );
}
