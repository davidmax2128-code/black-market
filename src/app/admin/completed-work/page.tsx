import { notFound } from "next/navigation";
import Link from "next/link";
import { AdminCompletedWorkClient } from "@/components/admin/AdminCompletedWorkClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminCompletedWorkPage() {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "deliverables:approve");
  if (context.role !== "SUPER_ADMIN") notFound();

  return (
    <PortalShell
      portal="SUPER_ADMIN"
      portalTitle="Super Admin · Completed Work"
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
            Review project completion submissions and compensation terms here.
            To approve individual worker-uploaded files, open submitted
            deliverables in project approvals.
          </p>
          <Link
            href="/admin/projects#deliverables"
            className="mt-4 inline-flex rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-200"
          >
            Review uploaded deliverables
          </Link>
        </header>
        <AdminCompletedWorkClient />
      </main>
    </PortalShell>
  );
}
