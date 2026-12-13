"use client";

import { useEffect, useState } from "react";
import { useProjectNotificationRealtime } from "@/lib/realtime/useProjectNotificationRealtime";

interface DashboardData {
  projects: Array<{
    id: string;
    title: string;
    status: string;
    deadline: string | null;
  }>;
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    deadline: string | null;
    completed_at: string | null;
  }>;
  deliverables: Array<{ id: string; review_status: string }>;
  completions: Array<{
    id: string;
    status: string;
    claim: { amount_cents: number; status: string } | null;
    payout: { amount_cents: number; status: string; paid_at: string | null } | null;
  }>;
  activity: Array<{
    id: string;
    action: string;
    projectTitle: string;
    created_at: string;
  }>;
}

export function WorkerDashboardSummary() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [realtimeRefresh, setRealtimeRefresh] = useState(0);
  const realtimeStatus = useProjectNotificationRealtime(() =>
    setRealtimeRefresh((current) => current + 1)
  );

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const [projectsResponse, tasksResponse, activityResponse, deliverablesResponse, completionsResponse] = await Promise.all([
          fetch("/api/portals/worker/projects"),
          fetch("/api/portals/worker/tasks"),
          fetch("/api/portals/worker/activity"),
          fetch("/api/portals/worker/deliverables"),
          fetch("/api/portals/worker/completions"),
        ]);
        const [projectsPayload, tasksPayload, activityPayload, deliverablesPayload, completionsPayload] = await Promise.all([
          projectsResponse.json(),
          tasksResponse.json(),
          activityResponse.json(),
          deliverablesResponse.json(),
          completionsResponse.json(),
        ]);
        if (!projectsResponse.ok || !tasksResponse.ok || !activityResponse.ok || !deliverablesResponse.ok || !completionsResponse.ok) {
          throw new Error(
            projectsPayload.error ??
              tasksPayload.error ??
              activityPayload.error ??
              deliverablesPayload.error ??
              completionsPayload.error ??
              "Could not load worker dashboard data."
          );
        }
        if (active) {
          setData({
            projects: projectsPayload.projects ?? [],
            tasks: tasksPayload.tasks ?? [],
            activity: activityPayload.activity ?? [],
            deliverables: deliverablesPayload.deliverables ?? [],
            completions: completionsPayload.submissions ?? [],
          });
          setError(null);
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load dashboard data.");
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [realtimeRefresh]);

  if (error && !data) return <p className="text-sm text-rose-300" role="alert">{error}</p>;
  if (!data) return <p className="text-sm text-white/55">Loading live workload…</p>;

  const now = Date.now();
  const inSevenDays = now + 7 * 24 * 60 * 60 * 1000;
  const pendingTasks = data.tasks.filter((task) => task.status !== "COMPLETED");
  const metrics = [
    ["Assigned projects", data.projects.length],
    ["New assignments", data.projects.filter((project) => project.status === "ASSIGNED").length],
    ["Projects in progress", data.projects.filter((project) => project.status === "IN_PROGRESS").length],
    ["Completed projects", data.projects.filter((project) => project.status === "COMPLETED").length],
    ["Pending tasks", pendingTasks.length],
    ["Tasks completed", data.tasks.filter((task) => task.status === "COMPLETED").length],
    ["Awaiting review", data.tasks.filter((task) => task.status === "SUBMITTED_FOR_REVIEW").length],
    [
      "Revision requests",
      data.tasks.filter((task) => task.status === "REVISION_REQUIRED").length +
        data.completions.filter((item) => item.status === "REVISION_REQUIRED").length,
    ],
    ["Approved submissions", data.deliverables.filter((item) => item.review_status === "APPROVED").length],
    [
      "My completed projects",
      data.completions.filter((item) => ["DELIVERED", "CLOSED"].includes(item.status)).length,
    ],
    [
      "Approved projects",
      data.completions.filter((item) => ["APPROVED", "DELIVERED", "CLOSED"].includes(item.status)).length,
    ],
    [
      "Submissions awaiting review",
      data.completions.filter((item) => ["SUBMITTED", "UNDER_REVIEW"].includes(item.status)).length,
    ],
    [
      "Approved compensation",
      new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
      }).format(
        data.completions
          .filter((item) => item.claim?.status === "APPROVED")
          .reduce((sum, item) => sum + (item.claim?.amount_cents ?? 0), 0) / 100
      ),
    ],
    [
      "Completed payouts",
      data.completions.filter((item) => item.payout?.status === "PAID").length,
    ],
    [
      "On-time completed tasks",
      data.tasks.filter((task) =>
        task.status === "COMPLETED" &&
        task.completed_at &&
        task.deadline &&
        new Date(task.completed_at).getTime() <= new Date(task.deadline).getTime()
      ).length,
    ],
    [
      "Deadlines this week",
      [...data.projects, ...data.tasks].filter((item) => {
        if (!item.deadline) return false;
        const deadline = new Date(item.deadline).getTime();
        return deadline >= now && deadline <= inSevenDays;
      }).length,
    ],
  ] as const;

  return (
    <section className="space-y-5">
      {error && <p className="text-xs text-amber-200" role="status">{error} Showing the latest available records.</p>}
      {realtimeStatus !== "connected" && (
        <p className="text-xs text-amber-200" role="status">
          Live updates are reconnecting. The dashboard will refresh periodically.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(([label, value]) => (
          <article key={label} className="nexora-card rounded-xl p-4">
            <p className="text-xs text-white/55">{label}</p>
            <p className="mt-1 text-2xl font-bold text-white">{value}</p>
          </article>
        ))}
      </div>
      <article className="nexora-card rounded-2xl p-5">
        <h2 className="font-bold text-white">Recent activity</h2>
        <ol className="mt-3 space-y-3">
          {data.activity.slice(0, 8).map((item) => (
            <li key={item.id} className="flex items-start justify-between gap-4 border-l border-cyan-300/30 pl-3">
              <div>
                <p className="text-sm text-white/80">{item.action.replace(/_/g, " ")}</p>
                <p className="text-xs text-white/50">{item.projectTitle}</p>
              </div>
              <time className="shrink-0 text-xs text-white/40">{new Date(item.created_at).toLocaleString()}</time>
            </li>
          ))}
          {!data.activity.length && <li className="text-sm text-white/50">No project activity recorded yet.</li>}
        </ol>
      </article>
    </section>
  );
}
