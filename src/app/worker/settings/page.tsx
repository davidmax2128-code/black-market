import Link from "next/link";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function WorkerSettingsPage() {
  const context = await requirePortalPageAccess("WORKER", "portal:worker");
  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <section className="nexora-card max-w-2xl space-y-4 rounded-2xl p-6">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">ACCOUNT SECURITY</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Worker settings</h1>
        </header>
        <p className="text-sm text-white/70">
          Worker access is protected by your account status, active employment,
          and assigned-project permissions.
        </p>
        <Link href="/settings/security" className="inline-flex rounded-lg border border-cyan-300/30 px-4 py-2 text-sm font-semibold text-cyan-100">
          Review account security
        </Link>
      </section>
    </PortalShell>
  );
}
