import { notFound } from "next/navigation";
import { PortalShell } from "@/components/portals/PortalShell";
import { CustomerProjectsPanel } from "@/components/customer/CustomerProjectsPanel";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function CustomerProjectPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const context = await requirePortalPageAccess("CUSTOMER", "customer:orders");
  const { projectId } = await params;
  const supabase = createSupabaseAdminClient();
  const { data: project, error } = await supabase
    .from("worker_projects")
    .select("id")
    .eq("id", projectId)
    .eq("customer_id", context.userId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) throw new Error(`Could not load customer project: ${error.message}`);
  if (!project) notFound();

  return (
    <PortalShell portal="CUSTOMER" portalTitle="Customer Workspace" email={context.email} fullName={context.profile.full_name} role={context.role} aal={context.aal}>
      <CustomerProjectsPanel projectId={project.id} />
    </PortalShell>
  );
}
