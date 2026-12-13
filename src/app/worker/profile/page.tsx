import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function WorkerProfilePage() {
  const context = await requirePortalPageAccess("WORKER", "portal:worker");
  const supabase = createSupabaseAdminClient();
  const { data: employee, error } = await supabase
    .from("employee_profiles")
    .select("employee_code, department, job_title, employment_status, hired_at")
    .eq("user_id", context.userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load worker profile: ${error.message}`);

  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <section className="nexora-card max-w-2xl space-y-5 rounded-2xl p-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">YOUR ACCOUNT</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Worker profile</h1>
        </header>
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><dt className="text-xs text-white/50">Name</dt><dd className="mt-1 text-white">{context.profile.full_name}</dd></div>
          <div><dt className="text-xs text-white/50">Email</dt><dd className="mt-1 text-white">{context.email}</dd></div>
          <div><dt className="text-xs text-white/50">Employee code</dt><dd className="mt-1 text-white">{employee?.employee_code ?? "—"}</dd></div>
          <div><dt className="text-xs text-white/50">Department</dt><dd className="mt-1 text-white">{employee?.department ?? "—"}</dd></div>
          <div><dt className="text-xs text-white/50">Job title</dt><dd className="mt-1 text-white">{employee?.job_title ?? "—"}</dd></div>
          <div><dt className="text-xs text-white/50">Employment status</dt><dd className="mt-1 text-white">{employee?.employment_status ?? "—"}</dd></div>
        </dl>
        <p className="text-sm text-white/55">For changes to your account details, contact your Admin.</p>
      </section>
    </PortalShell>
  );
}
