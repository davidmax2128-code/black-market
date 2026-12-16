"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FolderKanban,
  Search,
} from "lucide-react";
import type {
  WorkerTask,
  WorkerTaskStatus,
} from "@/lib/types/worker-task";
import { patchWorkerTask } from "@/lib/worker/task-state";
import { createWorkerRequestTimeout } from "@/lib/worker/request-timeout";
import { Badge, Input, Select } from "@/components/ui";

const transitions: Partial<Record<WorkerTaskStatus, WorkerTaskStatus[]>> = {
  NOT_STARTED: ["IN_PROGRESS", "WAITING_FOR_INFORMATION", "BLOCKED"],
  IN_PROGRESS: ["WAITING_FOR_INFORMATION", "BLOCKED", "SUBMITTED_FOR_REVIEW"],
  WAITING_FOR_INFORMATION: ["IN_PROGRESS", "BLOCKED"],
  BLOCKED: ["IN_PROGRESS", "WAITING_FOR_INFORMATION"],
  REVISION_REQUIRED: ["IN_PROGRESS", "SUBMITTED_FOR_REVIEW"],
};

const statusLabels: Record<WorkerTaskStatus, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  WAITING_FOR_INFORMATION: "Waiting for information",
  BLOCKED: "Blocked",
  SUBMITTED_FOR_REVIEW: "Submitted for review",
  REVISION_REQUIRED: "Revision required",
  COMPLETED: "Completed",
};

const actionLabels: Partial<Record<WorkerTaskStatus, string>> = {
  IN_PROGRESS: "Start work",
  WAITING_FOR_INFORMATION: "Request information",
  BLOCKED: "Mark blocked",
  SUBMITTED_FOR_REVIEW: "Submit for review",
};

const statusOptions: WorkerTaskStatus[] = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "WAITING_FOR_INFORMATION",
  "BLOCKED",
  "SUBMITTED_FOR_REVIEW",
  "REVISION_REQUIRED",
  "COMPLETED",
];

function isWorkerTaskStatus(value: string): value is WorkerTaskStatus {
  return statusOptions.includes(value as WorkerTaskStatus);
}

function statusTone(
  status: WorkerTaskStatus
): "success" | "warning" | "info" {
  if (status === "COMPLETED") {
    return "success";
  }
  if (status === "BLOCKED" || status === "REVISION_REQUIRED") {
    return "warning";
  }
  return "info";
}

function priorityTone(
  priority: WorkerTask["priority"]
): "danger" | "warning" | "neutral" | "info" {
  if (priority === "URGENT") {
    return "danger";
  }
  if (priority === "HIGH") {
    return "warning";
  }
  if (priority === "LOW") {
    return "neutral";
  }
  return "info";
}

function formatDeadline(deadline: string) {
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(deadline));
}

export function WorkerTasksClient() {
  const [tasks, setTasks] = useState<WorkerTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<"ALL" | WorkerTaskStatus>("ALL");
  const [searchText, setSearchText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const requestTimeout = createWorkerRequestTimeout(15000);

    async function loadTasks() {
      try {
        const response = await fetch("/api/portals/worker/tasks", {
          signal: requestTimeout.controller.signal,
          cache: "no-store",
        });
        const payload: { error?: string; tasks?: WorkerTask[] } =
          await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load your assigned tasks.");
        }
        if (!Array.isArray(payload.tasks)) {
          throw new Error("The assigned tasks response was invalid.");
        }
        if (active) setTasks(payload.tasks);
      } catch (cause) {
        if (!active) return;
        setLoadError(
          requestTimeout.controller.signal.aborted
            ? "Loading tasks timed out. Please try again."
            : cause instanceof Error
              ? cause.message
              : "Could not load your assigned tasks."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadTasks();
    return () => {
      active = false;
      requestTimeout.controller.abort();
      requestTimeout.clear();
    };
  }, [loadAttempt]);

  const now = Date.now();
  const openCount = tasks.filter((task) => task.status !== "COMPLETED").length;
  const inProgressCount = tasks.filter((task) => task.status === "IN_PROGRESS").length;
  const reviewCount = tasks.filter((task) => task.status === "SUBMITTED_FOR_REVIEW").length;
  const overdueCount = tasks.filter(
    (task) =>
      task.status !== "COMPLETED" &&
      task.deadline !== null &&
      new Date(task.deadline).getTime() < now
  ).length;
  const query = searchText.trim().toLocaleLowerCase();
  const visibleTasks = tasks.filter((task) => {
    const matchesStatus = statusFilter === "ALL" || task.status === statusFilter;
    const matchesSearch =
      !query ||
      `${task.title} ${task.project_title} ${task.description} ${task.required_deliverable}`
        .toLocaleLowerCase()
        .includes(query);
    return matchesStatus && matchesSearch;
  });

  async function updateTask(task: WorkerTask, status: WorkerTaskStatus) {
    const previousTask = task;
    setTasks((current) => patchWorkerTask(current, task.id, { status }));
    setBusy(task.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/worker/tasks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId: task.id, status, note: notes[task.id] ?? "" }),
      });
      const payload: { error?: string; task?: Partial<WorkerTask> } =
        await response.json();
      if (!response.ok || !payload.task) {
        throw new Error(payload.error ?? "Could not update task.");
      }
      setTasks((current) => patchWorkerTask(current, task.id, payload.task ?? {}));
      setNotice(`Task "${task.title}" updated.`);
      setNotes((current) => ({ ...current, [task.id]: "" }));
    } catch (cause) {
      setTasks((current) =>
        patchWorkerTask(current, task.id, previousTask)
      );
      setError(cause instanceof Error ? cause.message : "Could not update task.");
    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <section
        className="space-y-4"
        aria-busy="true"
        aria-label="Loading assigned tasks"
      >
        <div className="h-24 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
        <div className="h-40 animate-pulse rounded-2xl border border-white/10 bg-white/[0.04]" />
      </section>
    );
  }

  if (loadError && !tasks.length) {
    return (
      <section
        className="rounded-2xl border border-rose-300/20 bg-rose-300/[0.05] p-6 sm:p-8"
        role="alert"
      >
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-200" />
          <div>
            <h2 className="font-semibold text-white">Tasks couldn&apos;t load</h2>
            <p className="mt-1 text-sm leading-6 text-white/65">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                setLoadError(null);
                setLoadAttempt((attempt) => attempt + 1);
              }}
              className="mt-4 inline-flex min-h-10 items-center rounded-lg border border-rose-200/20 px-3 text-sm font-semibold text-rose-100 transition hover:bg-rose-200/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-200"
            >
              Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!tasks.length) {
    return (
      <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#101827] via-[#0B1120] to-[#090F1B] p-7 sm:p-10">
        <div className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-cyan-300/[0.07] blur-3xl" />
        <div className="relative max-w-xl">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-cyan-300/15 bg-cyan-300/[0.07] text-cyan-200">
            <ClipboardList className="h-5 w-5" />
          </span>
          <h2 className="mt-5 text-xl font-semibold text-white">You&apos;re all caught up</h2>
          <p className="mt-2 text-sm leading-6 text-white/60">
            There are no tasks assigned to you right now. New work will appear here when it is added to one of your projects.
          </p>
          <Link
            href="/worker"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-semibold text-[#07131B] transition hover:bg-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-200"
          >
            View workspace overview
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5" aria-busy={busy !== null}>
      {(loadError || error) && (
        <p
          className="rounded-xl border border-rose-300/20 bg-rose-300/[0.06] p-4 text-sm text-rose-100"
          role="alert"
        >
          {loadError ?? error}
        </p>
      )}
      {notice && (
        <p
          className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4 text-sm text-emerald-100"
          role="status"
        >
          {notice}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Open tasks", value: openCount, icon: ClipboardList, color: "text-cyan-200" },
          { label: "In progress", value: inProgressCount, icon: Clock3, color: "text-blue-200" },
          { label: "Awaiting review", value: reviewCount, icon: CheckCircle2, color: "text-violet-200" },
          { label: "Overdue", value: overdueCount, icon: CalendarDays, color: "text-rose-200" },
        ].map(({ label, value, icon: Icon, color }) => (
          <article
            key={label}
            className="rounded-xl border border-white/[0.08] bg-[#0B1120]/90 p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-white/60">{label}</p>
              <Icon className={`h-4 w-4 ${color}`} aria-hidden="true" />
            </div>
            <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
          </article>
        ))}
      </div>

      <div className="grid gap-3 rounded-2xl border border-white/[0.08] bg-[#0B1120]/80 p-4 sm:grid-cols-[minmax(0,1fr)_220px]">
        <label className="relative block">
          <span className="sr-only">Search tasks and projects</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" />
          <Input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search tasks or projects"
            className="min-h-11 rounded-xl border-white/10 bg-black/20 pl-10 pr-3 text-white placeholder:text-white/35 focus:border-cyan-300/40 focus:ring-cyan-300/10"
          />
        </label>
        <label>
          <span className="sr-only">Filter tasks by status</span>
          <Select
            value={statusFilter}
            onChange={(event) => {
              const value = event.target.value;
              setStatusFilter(value === "ALL" || isWorkerTaskStatus(value) ? value : "ALL");
            }}
            className="min-h-11 rounded-xl border-white/10 bg-[#101827] px-3 text-white focus:border-cyan-300/40 focus:ring-cyan-300/10"
          >
            <option value="ALL">All task statuses</option>
            {statusOptions.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {visibleTasks.length ? (
        <div className="space-y-4">
          {visibleTasks.map((task) => {
            const isOverdue =
              task.status !== "COMPLETED" &&
              task.deadline !== null &&
              new Date(task.deadline).getTime() < now;

            return (
              <article
                key={task.id}
                className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#101827] to-[#0B1120] p-5 shadow-lg shadow-black/10 transition-colors hover:border-cyan-300/20 sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <Link
                      href={`/worker/projects/${task.project_id}`}
                      className="inline-flex max-w-full items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-200/80 transition hover:text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                    >
                      <FolderKanban className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{task.project_title}</span>
                    </Link>
                    <h2 className="mt-2 text-lg font-semibold leading-snug text-white sm:text-xl">
                      {task.title}
                    </h2>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <Badge tone={statusTone(task.status)}>
                      {statusLabels[task.status]}
                    </Badge>
                    <Badge tone={priorityTone(task.priority)}>
                      {task.priority} priority
                    </Badge>
                  </div>
                </div>

                {task.description && (
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-white/65">
                    {task.description}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 border-y border-white/[0.07] py-3 text-sm">
                  {task.deadline && (
                    <p className={`inline-flex items-center gap-2 ${isOverdue ? "text-rose-200" : "text-white/60"}`}>
                      <CalendarDays className="h-4 w-4" />
                      {isOverdue ? "Overdue · " : "Due "}
                      {formatDeadline(task.deadline)}
                    </p>
                  )}
                  {task.required_deliverable && (
                    <p className="text-white/60">
                      <span className="font-medium text-white/80">Deliverable:</span>{" "}
                      {task.required_deliverable}
                    </p>
                  )}
                </div>

                <label className="mt-4 block text-sm font-medium text-white/75">
                  Work note
                  <textarea
                    value={notes[task.id] ?? ""}
                    onChange={(event) =>
                      setNotes((current) => ({ ...current, [task.id]: event.target.value }))
                    }
                    maxLength={2000}
                    rows={2}
                    placeholder="Add context for your team (optional)"
                    className="mt-2 min-h-20 w-full resize-y rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white placeholder:text-white/35 focus:border-cyan-300/40 focus:outline-none focus:ring-2 focus:ring-cyan-300/10"
                  />
                </label>

                <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <Link
                    href={`/worker/projects/${task.project_id}`}
                    className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-white/60 transition hover:text-cyan-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
                  >
                    View project
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <div className="flex flex-wrap gap-2">
                    {(transitions[task.status] ?? []).map((status) => (
                      <button
                        key={status}
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void updateTask(task, status)}
                        className={`inline-flex min-h-10 items-center justify-center rounded-lg border px-3.5 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-50 ${
                          status === "SUBMITTED_FOR_REVIEW"
                            ? "border-cyan-300/25 bg-cyan-300/10 text-cyan-100 hover:bg-cyan-300/15"
                            : "border-white/10 bg-white/[0.035] text-white/75 hover:border-white/20 hover:bg-white/[0.07]"
                        }`}
                      >
                        {busy === task.id ? "Saving…" : actionLabels[status] ?? statusLabels[status]}
                      </button>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B1120]/70 p-6 text-center">
          <p className="text-sm text-white/65">No tasks match your current search or status filter.</p>
          <button
            type="button"
            onClick={() => {
              setSearchText("");
              setStatusFilter("ALL");
            }}
            className="mt-3 text-sm font-semibold text-cyan-200 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            Clear filters
          </button>
        </div>
      )}
    </section>
  );
}
