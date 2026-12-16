import { requirePortalPageAccess } from "@/lib/auth/guards";
import { PortalShell } from "@/components/portals/PortalShell";
import { SecurityDashboardClient } from "@/components/security/SecurityDashboardClient";

export const dynamic = "force-dynamic";

export default async function AdminSecurityDashboardPage() {
  // Strictly requires SUPER_ADMIN role + AAL2 verification
  const context = await requirePortalPageAccess("ADMIN", "portal:security");

  return (
    <PortalShell
      portal="ADMIN"
      portalTitle="Super Admin Security Command (/admin/security)"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
          IMMUTABLE GOVERNANCE &amp; ZERO-TRUST TELEMETRY
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] mt-1">
          Enterprise Security Management Dashboard
        </h1>
        <p className="text-sm text-[#F8FAFC]/70 mt-1">
          Manage staff invitations, session revocations, account suspensions,
          and immutable privilege audit history. Super Admin accounts retain
          mandatory AAL2 protection.
        </p>
      </div>
      <SecurityDashboardClient />
    </PortalShell>
  );
}
