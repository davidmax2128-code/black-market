import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { WorkerTask } from "@/lib/types/worker-task";

interface WorkerTaskRow extends Omit<WorkerTask, "project_title"> {
  worker_projects: {
    title: string;
    assigned_worker_id: string;
    archived_at: string | null;
  };
}

export async function getAssignedWorkerTasks(workerId: string) {
  const { data, error } = await createSupabaseAdminClient()
    .from("project_tasks")
    .select(
      "id, project_id, title, description, required_deliverable, status, priority, deadline, submitted_at, completed_at, updated_at, worker_projects!inner(title, assigned_worker_id, archived_at)"
    )
    .eq("assigned_worker_id", workerId)
    .eq("worker_projects.assigned_worker_id", workerId)
    .is("worker_projects.archived_at", null)
    .order("deadline", { ascending: true, nullsFirst: false })
    .returns<WorkerTaskRow[]>();

  if (error) {
    return { tasks: null, error };
  }

  return {
    tasks: (data ?? []).map(({ worker_projects, ...task }) => ({
      ...task,
      project_title: worker_projects.title,
    })),
    error: null,
  };
}
