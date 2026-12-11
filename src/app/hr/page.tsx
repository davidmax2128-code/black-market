import { CalendarCheck, FileCheck2, ShieldAlert, Users } from "lucide-react";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { PortalShell } from "@/components/portals/PortalShell";

export const dynamic = "force-dynamic";

export default async function HrPortalPage() {
  const context = await requirePortalPageAccess("HR", "portal:hr");

  return (
    <PortalShell
      portal="HR"
      portalTitle="Human Resources Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="space-y-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8B5CF6]">
            PEOPLE OPERATIONS
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#F8FAFC] mt-1">
            Employee Management and Operations
          </h1>
        </div>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <Users className="h-5 w-5 text-[#8B5CF6]" />
            <h2 className="font-bold text-[#F8FAFC]">Employee Directory</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Manage staff profiles, employment status, and performance records
              via <code>/api/portals/hr/payroll</code>.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <CalendarCheck className="h-5 w-5 text-[#22D3EE]" />
            <h2 className="font-bold text-[#F8FAFC]">Attendance &amp; Leave</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              Track attendance, review leave requests, and maintain confidential
              staff documentation.
            </p>
          </div>
          <div className="nexora-card nexora-card-hover rounded-2xl p-6 space-y-3">
            <ShieldAlert className="h-5 w-5 text-amber-300" />
            <h2 className="font-bold text-[#F8FAFC]">Payroll Segregation</h2>
            <p className="text-xs text-[#F8FAFC]/70">
              HR calculates payroll runs, but database constraints and RBAC
              prevent HR from approving their own salary or viewing customer
              transactions.
            </p>
          </div>
        </section>

        <section className="nexora-card rounded-2xl p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#F8FAFC]/80 mb-3 flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-[#8B5CF6]" />
            Active Server-Verified Permissions
          </h2>
          <div className="flex flex-wrap gap-2">
            {context.permissions.map((perm) => (
              <span
                key={perm}
                className="rounded-lg border border-white/10 bg-[#070B14] px-2.5 py-1 font-mono text-xs text-[#8B5CF6]"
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
