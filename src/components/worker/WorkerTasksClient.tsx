"use client";

import { useEffect, useState } from "react";

interface WorkerTask {
  id: string;
  project_id: string;
  title: string;
  description: string;
  required_deliverable: string;
  status: string;
  priority: string;
  deadline: string | null;
}

const transitions: Record<string, string[]> = {
  NOT_STARTED: ["IN_PROGRESS", "WAITING_FOR_INFORMATION", "BLOCKED"],
  IN_PROGRESS: ["WAITING_FOR_INFORMATION", "BLOCKED", "SUBMITTED_FOR_REVIEW"],
  WAITING_FOR_INFORMATION: ["IN_PROGRESS", "BLOCKED"],
  BLOCKED: ["IN_PROGRESS", "WAITING_FOR_INFORMATION"],
  REVISION_REQUIRED: ["IN_PROGRESS", "SUBMITTED_FOR_REVIEW"],
};

export function WorkerTasksClient() {
  const [tasks, setTasks] = useState<WorkerTask[]>([]);
  const [projectNames, setProjectNames] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const [tasksResponse, projectsResponse] = await Promise.all([
      fetch("/api/portals/worker/tasks"),
      fetch("/api/portals/worker/projects"),
    ]);
    const [tasksPayload, projectsPayload] = await Promise.all([
      tasksResponse.json(),
      projectsResponse.json(),
    ]);
    if (!tasksResponse.ok || !projectsResponse.ok) {
      throw new Error(tasksPayload.error ?? projectsPayload.error ?? "Could not load tasks.");
    }
    setTasks(tasksPayload.tasks ?? []);
    setProjectNames(
      Object.fromEntries(
        (projectsPayload.projects ?? []).map((project: { id: string; title: string }) => [
          project.id,
          project.title,
        ])
      )
    );
  }

  useEffect(() => {
    let active = true;
    load()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load tasks.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function updateTask(task: WorkerTask, status: string) {
    setBusy(task.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/worker/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: task.id, status, note: notes[task.id] ?? "" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update task.");
      setTasks((current) =>
        current.map((item) => (item.id === task.id ? { ...item, ...payload.task } : item))
      );
      setNotice(`Task "${task.title}" updated.`);
      setNotes((current) => ({ ...current, [task.id]: "" }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update task.");
    } finally {
      setBusy(null);
    }
  }

  if (loading) return <p className="text-sm text-white/60">Loading tasks…</p>;
  if (error && !tasks.length) return <p className="text-sm text-rose-300" role="alert">{error}</p>;
  if (!tasks.length) {
    return <p className="nexora-card rounded-2xl p-6 text-sm text-white/65">No tasks assigned yet.</p>;
  }

  return (
    <section className="space-y-4">
      {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
      {notice && <p className="text-sm text-emerald-300" role="status">{notice}</p>}
      {tasks.map((task) => (
        <article key={task.id} className="nexora-card rounded-2xl p-5">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-cyan-300">
                {projectNames[task.project_id] ?? "Assigned project"} · {task.priority}
              </p>
              <h2 className="mt-1 font-bold text-white">{task.title}</h2>
            </div>
            <span className="text-xs text-cyan-200">{task.status.replace(/_/g, " ")}</span>
          </div>
          {task.description && <p className="mt-3 whitespace-pre-wrap text-sm text-white/70">{task.description}</p>}
          {task.required_deliverable && (
            <p className="mt-3 text-sm text-white/65">
              <strong>Required deliverable:</strong> {task.required_deliverable}
            </p>
          )}
          {task.deadline && (
            <p className="mt-2 text-xs text-white/50">Due {new Date(task.deadline).toLocaleString()}</p>
          )}
          <label className="mt-4 block text-xs text-white/65">
            Work note
            <textarea
              value={notes[task.id] ?? ""}
              onChange={(event) => setNotes((current) => ({ ...current, [task.id]: event.target.value }))}
              maxLength={2000}
              rows={2}
              className="mt-2 w-full rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {(transitions[task.status] ?? []).map((status) => (
              <button
                key={status}
                type="button"
                disabled={busy === task.id}
                onClick={() => void updateTask(task, status)}
                className="rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 text-xs font-semibold text-cyan-100 disabled:opacity-50"
              >
                {busy === task.id ? "Saving…" : status.replace(/_/g, " ")}
              </button>
            ))}
          </div>
        </article>
      ))}
    </section>
  );
}
