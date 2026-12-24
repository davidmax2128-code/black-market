import { AdminProjectsClient } from "@/components/admin/AdminProjectsClient";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminProjectCommunicationPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "projects:assign");
  const { projectId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: project, error } = await supabase
    .from("worker_projects")
    .select("id, title")
    .eq("id", projectId)
    .maybeSingle();
  if (error) throw new Error(`Could not load project conversation: ${error.message}`);
  if (!project) notFound();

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
          <h1 className="mt-1 text-2xl font-bold text-white">{project.title}</h1>
          <p className="mt-2 text-sm text-white/60">Authorized project conversation and delivery controls.</p>
        </header>
        <AdminProjectsClient initialProjectId={project.id} />
      </div>
    </PortalShell>
  );
}
