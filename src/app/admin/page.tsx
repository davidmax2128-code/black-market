import Link from "next/link";
import { Package, ShieldAlert, ShoppingBag, Users } from "lucide-react";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { PortalShell } from "@/components/portals/PortalShell";

export const dynamic = "force-dynamic";

export default async function AdminPortalPage() {
  const context = await requirePortalPageAccess("ADMIN", "portal:admin");

  return (
    <PortalShell
      portal="ADMIN"
      portalTitle="Admin Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              EXECUTIVE CONTROL
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] mt-1">
              Business Administration &amp; Operations
            </h1>
          </div>
          {context.role === "SUPER_ADMIN" && (
            <Link
              href="/admin/security"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-2.5 text-sm font-semibold text-[#F8FAFC]"
            >
              <ShieldAlert className="h-4 w-4" />
              Open /admin/security Command
            </Link>
          )}
        </div>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Package className="h-5 w-5 text-[#22D3EE]" />
            <h2 className="font-bold text-[#F8FAFC]">Products &amp; Pricing</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Manage studio products, descriptions, pricing, and digital
              product deliverables via <code>/api/portals/admin/products</code>.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <ShoppingBag className="h-5 w-5 text-[#8B5CF6]" />
            <h2 className="font-bold text-[#F8FAFC]">Orders &amp; Assignments</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Manage client orders, assign projects to workers, and approve
              submitted deliverables.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Users className="h-5 w-5 text-[#1677FF]" />
            <h2 className="font-bold text-[#F8FAFC]">Boundary Separation</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              {context.role === "SUPER_ADMIN"
                ? "Super Admin holds full governance access across all portals and /admin/security."
                : "Standard Admin accounts are isolated from Super Admin privilege assignments, merchant secrets, and full payroll runs."}
            </p>
          </div>
        </section>

        <section className="nexora-card rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#F8FAFC]/80 mb-3">
            Active Server-Verified Permissions ({context.permissions.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {context.permissions.map((perm) => (
              <span
                key={perm}
                className="rounded-lg border border-white/10 bg-[#070B14] px-2.5 py-1 font-mono text-xs text-[#22D3EE]"
              >
                {perm}
              </span>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
