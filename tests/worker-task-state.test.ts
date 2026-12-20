import { describe, expect, it } from "vitest";
import type { WorkerTask } from "@/lib/types/worker-task";
import { patchWorkerTask } from "@/lib/worker/task-state";

const task: WorkerTask = {
  id: "task-1",
  project_id: "project-1",
  project_title: "Website",
  title: "Build landing page",
  description: "",
  required_deliverable: "",
  status: "NOT_STARTED",
  priority: "NORMAL",
  deadline: null,
  submitted_at: null,
  completed_at: null,
  updated_at: "2025-01-01T00:00:00.000Z",
};

describe("worker task state updates", () => {
  it("applies an optimistic status and restores the snapshot after failure", () => {
    const tasks = [task];
    const optimistic = patchWorkerTask(tasks, task.id, {
      status: "IN_PROGRESS",
    });

    expect(optimistic[0].status).toBe("IN_PROGRESS");
    expect(tasks[0].status).toBe("NOT_STARTED");
    expect(patchWorkerTask(optimistic, task.id, task)[0]).toEqual(task);
  });
});
