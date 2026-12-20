import { notFound } from "next/navigation";
import { AdminCompletedWorkClient } from "@/components/admin/AdminCompletedWorkClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminCompletedWorkPage() {
  const context = await requirePortalPageAccess("ADMIN", "deliverables:approve");
  if (context.role !== "SUPER_ADMIN") notFound();

  return (
    <PortalShell
      portal="ADMIN"
      portalTitle="Admin Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <main className="mx-auto max-w-7xl space-y-6 p-6 sm:p-10">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            SUPER ADMIN · DELIVERY GOVERNANCE
          </p>
          <h1 className="mt-1 text-2xl font-bold text-[#F8FAFC]">
            Completed work review
          </h1>
          <p className="mt-2 max-w-3xl text-sm text-[#F8FAFC]/60">
            Review evidence, request revisions, approve work and compensation
            terms, then publish only approved customer deliverables.
          </p>
        </header>
        <AdminCompletedWorkClient />
      </main>
    </PortalShell>
  );
}
