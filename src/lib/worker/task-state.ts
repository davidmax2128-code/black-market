import type { WorkerTask } from "@/lib/types/worker-task";

export function patchWorkerTask(
  tasks: WorkerTask[],
  taskId: string,
  patch: Partial<WorkerTask>
): WorkerTask[] {
  return tasks.map((task) =>
    task.id === taskId ? { ...task, ...patch } : task
  );
}
