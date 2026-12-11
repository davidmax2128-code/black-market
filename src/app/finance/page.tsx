import { Landmark, Receipt, ShieldCheck } from "lucide-react";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { PortalShell } from "@/components/portals/PortalShell";

export const dynamic = "force-dynamic";

export default async function FinancePortalPage() {
  const context = await requirePortalPageAccess("FINANCE", "portal:finance");

  return (
    <PortalShell
      portal="FINANCE"
      portalTitle="Finance Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            TREASURY &amp; RECONCILIATION
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] mt-1">
            Financial Operations and Reconciliation
          </h1>
        </div>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Landmark className="h-5 w-5 text-[#22D3EE]" />
            <h2 className="font-bold text-[#F8FAFC]">Transactions &amp; Revenue</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              View verified transactions, reconcile payments, and prepare
              financial reports via <code>/api/portals/finance/transactions</code>.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Receipt className="h-5 w-5 text-[#8B5CF6]" />
            <h2 className="font-bold text-[#F8FAFC]">Invoices &amp; Payouts</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Manage customer invoices, record expenses, review refunds, and
              prepare payout records with dual-control Super Admin approval.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <ShieldCheck className="h-5 w-5 text-[#1677FF]" />
            <h2 className="font-bold text-[#F8FAFC]">Strict Restrictions</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Role management, product pricing updates, employee account
              administration, and unapproved payouts remain blocked.
            </p>
          </div>
        </section>

        <section className="nexora-card rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#F8FAFC]/80 mb-3">
            Active Server-Verified Permissions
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
