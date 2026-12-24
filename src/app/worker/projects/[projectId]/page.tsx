import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portals/PortalShell";
import { WorkerProjectDetailClient } from "@/components/worker/WorkerProjectDetailClient";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function WorkerProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const context = await requirePortalPageAccess("WORKER", "worker:view_assigned_projects");
  const { projectId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: project, error } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("id", projectId)
    .eq("assigned_worker_id", context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw new Error(`Could not load project: ${error.message}`);
  if (!project) notFound();

  return (
    <PortalShell portal="WORKER" portalTitle="Worker Portal" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <WorkerProjectDetailClient projectId={project.id} />
    </PortalShell>
  );
}
