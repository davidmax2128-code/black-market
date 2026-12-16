"use client";

import { useEffect, useState } from "react";
import { useProjectNotificationRealtime } from "@/lib/realtime/useProjectNotificationRealtime";
import { createWorkerRequestTimeout } from "@/lib/worker/request-timeout";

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
  deliverables: Array<{
    id: string;
    file_name: string;
    summary: string;
    review_status: string;
    submitted_at: string;
  }>;
  notifications: Array<{
    id: string;
    title: string;
    body: string;
    read_at: string | null;
    created_at: string;
  }>;
  messages: Array<{
    id: string;
    body: string;
    created_at: string;
    sender: { full_name: string } | null;
    project: { title: string } | null;
  }>;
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
  const [contactStatus, setContactStatus] = useState<{
    saved: boolean;
  } | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [realtimeRefresh, setRealtimeRefresh] = useState(0);
  const realtimeStatus = useProjectNotificationRealtime(() =>
    setRealtimeRefresh((current) => current + 1)
  );

  useEffect(() => {
    let active = true;
    fetch("/api/portals/worker/profile")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load worker contact status.");
        if (active) {
          setContactStatus({
            saved: Boolean(payload.contact?.phone_number),
          });
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setContactError(cause instanceof Error ? cause.message : "Could not load worker contact status.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controllers = new Set<AbortController>();
    async function refresh() {
      const requestTimeout = createWorkerRequestTimeout(15000);
      const { controller } = requestTimeout;
      controllers.add(controller);
      try {
        const [
          projectsResponse,
          tasksResponse,
          activityResponse,
          deliverablesResponse,
          completionsResponse,
          notificationsResponse,
          messagesResponse,
        ] = await Promise.all([
          fetch("/api/portals/worker/projects", { signal: controller.signal }),
          fetch("/api/portals/worker/tasks", { signal: controller.signal }),
          fetch("/api/portals/worker/activity", { signal: controller.signal }),
          fetch("/api/portals/worker/deliverables", { signal: controller.signal }),
          fetch("/api/portals/worker/completions", { signal: controller.signal }),
          fetch("/api/portals/worker/notifications", { signal: controller.signal }),
          fetch("/api/portals/worker/messages", { signal: controller.signal }),
        ]);
        const [
          projectsPayload,
          tasksPayload,
          activityPayload,
          deliverablesPayload,
          completionsPayload,
          notificationsPayload,
          messagesPayload,
        ] = await Promise.all([
          projectsResponse.json(),
          tasksResponse.json(),
          activityResponse.json(),
          deliverablesResponse.json(),
          completionsResponse.json(),
          notificationsResponse.json(),
          messagesResponse.json(),
        ]);
        if (
          !projectsResponse.ok ||
          !tasksResponse.ok ||
          !activityResponse.ok ||
          !deliverablesResponse.ok ||
          !completionsResponse.ok ||
          !notificationsResponse.ok ||
          !messagesResponse.ok
        ) {
          throw new Error(
            projectsPayload.error ??
              tasksPayload.error ??
              activityPayload.error ??
              deliverablesPayload.error ??
              completionsPayload.error ??
              notificationsPayload.error ??
              messagesPayload.error ??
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
            notifications: notificationsPayload.notifications ?? [],
            messages: messagesPayload.messages ?? [],
          });
          setError(null);
        }
      } catch (cause) {
        if (active) {
          setError(
            controller.signal.aborted
              ? "Loading dashboard data timed out. Please retry."
              : cause instanceof Error
                ? cause.message
                : "Could not load dashboard data."
          );
        }
      } finally {
        requestTimeout.clear();
        controllers.delete(controller);
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
      controllers.forEach((controller) => controller.abort());
    };
  }, [realtimeRefresh]);

  if (error && !data) {
    return (
      <div className="space-y-3" role="alert">
        <p className="text-sm text-rose-300">{error}</p>
        <button
          type="button"
          onClick={() => setRealtimeRefresh((current) => current + 1)}
          className="min-h-10 rounded-lg border border-white/10 px-3 text-sm font-semibold text-white/80 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
        >
          Retry dashboard
        </button>
      </div>
    );
  }
  if (!data) return <p className="text-sm text-white/55">Loading live workload…</p>;

  const now = Date.now();
  const inSevenDays = now + 7 * 24 * 60 * 60 * 1000;
  const pendingTasks = data.tasks.filter((task) => task.status !== "COMPLETED");
  const upcomingDeadlines = [
    ...data.projects.map((project) => ({
      id: `project-${project.id}`,
      title: project.title,
      deadline: project.deadline,
      kind: "Project",
    })),
    ...data.tasks.map((task) => ({
      id: `task-${task.id}`,
      title: task.title,
      deadline: task.deadline,
      kind: "Task",
    })),
  ]
    .filter(
      (item): item is typeof item & { deadline: string } =>
        item.deadline !== null && new Date(item.deadline).getTime() >= now
    )
    .sort((left, right) => new Date(left.deadline).getTime() - new Date(right.deadline).getTime())
    .slice(0, 5);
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
      {contactStatus && !contactStatus.saved && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-amber-100">Add a contact number</p>
            <p className="mt-1 text-xs text-white/55">
              Save a reachable phone number in your profile to keep your contact details current.
            </p>
          </div>
          <a href="/worker/profile" className="shrink-0 rounded-lg border border-amber-200/20 px-3 py-2 text-xs font-semibold text-amber-100">Review profile</a>
        </div>
      )}
      {contactError && <p className="text-xs text-amber-200" role="status">{contactError}</p>}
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
      <div className="grid gap-5 xl:grid-cols-2">
        <article className="nexora-card rounded-2xl p-5">
          <h2 className="font-bold text-white">Upcoming deadlines</h2>
          <ol className="mt-3 space-y-3">
            {upcomingDeadlines.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 border-l border-cyan-300/30 pl-3">
                <div>
                  <p className="text-sm text-white/80">{item.title}</p>
                  <p className="text-xs text-white/45">{item.kind}</p>
                </div>
                <time className="shrink-0 text-xs text-white/45">{new Date(item.deadline).toLocaleDateString()}</time>
              </li>
            ))}
            {!upcomingDeadlines.length && <li className="text-sm text-white/45">No upcoming deadlines.</li>}
          </ol>
        </article>
        <article className="nexora-card rounded-2xl p-5">
          <h2 className="font-bold text-white">Recent messages</h2>
          <ol className="mt-3 space-y-3">
            {data.messages.slice(-5).reverse().map((message) => (
              <li key={message.id} className="rounded-xl border border-white/5 bg-white/[0.025] p-3">
                <div className="flex justify-between gap-3">
                  <p className="text-xs font-semibold text-cyan-100">{message.sender?.full_name ?? "Project team"} · {message.project?.title ?? "Assigned project"}</p>
                  <time className="shrink-0 text-[11px] text-white/35">{new Date(message.created_at).toLocaleDateString()}</time>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-white/65">{message.body}</p>
              </li>
            ))}
            {!data.messages.length && <li className="text-sm text-white/45">No project messages yet.</li>}
          </ol>
        </article>
        <article className="nexora-card rounded-2xl p-5">
          <h2 className="font-bold text-white">Latest assignments</h2>
          <ol className="mt-3 space-y-3">
            {data.projects.slice(0, 5).map((project) => (
              <li key={project.id} className="flex items-start justify-between gap-4 rounded-xl border border-white/5 bg-white/[0.025] p-3">
                <div>
                  <p className="text-sm font-medium text-white/80">{project.title}</p>
                  <p className="text-xs text-white/45">{project.status.replace(/_/g, " ")}</p>
                </div>
                {project.deadline && <time className="shrink-0 text-xs text-white/40">{new Date(project.deadline).toLocaleDateString()}</time>}
              </li>
            ))}
            {!data.projects.length && <li className="text-sm text-white/45">No assignments yet.</li>}
          </ol>
        </article>
        <article className="nexora-card rounded-2xl p-5">
          <h2 className="font-bold text-white">Latest deliverables</h2>
          <ol className="mt-3 space-y-3">
            {data.deliverables.slice(0, 5).map((deliverable) => (
              <li key={deliverable.id} className="rounded-xl border border-white/5 bg-white/[0.025] p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="break-all text-sm font-medium text-white/80">{deliverable.file_name}</p>
                  <span className="shrink-0 rounded-full bg-cyan-300/10 px-2 py-0.5 text-[10px] text-cyan-100">{deliverable.review_status.replace(/_/g, " ")}</span>
                </div>
                {deliverable.summary && <p className="mt-1 line-clamp-2 text-xs text-white/45">{deliverable.summary}</p>}
                <time className="mt-2 block text-[11px] text-white/35">{new Date(deliverable.submitted_at).toLocaleString()}</time>
              </li>
            ))}
            {!data.deliverables.length && <li className="text-sm text-white/45">No deliverables submitted yet.</li>}
          </ol>
        </article>
        <article className="nexora-card rounded-2xl p-5">
          <h2 className="font-bold text-white">Notifications</h2>
          <ol className="mt-3 space-y-3">
            {data.notifications.slice(0, 5).map((notification) => (
              <li key={notification.id} className="rounded-xl border border-white/5 bg-white/[0.025] p-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-white/80">{notification.title}</p>
                  {!notification.read_at && <span className="rounded-full bg-cyan-300/10 px-2 py-0.5 text-[10px] text-cyan-100">NEW</span>}
                </div>
                <p className="mt-1 text-xs text-white/50">{notification.body}</p>
                <time className="mt-2 block text-[11px] text-white/35">{new Date(notification.created_at).toLocaleString()}</time>
              </li>
            ))}
            {!data.notifications.length && <li className="text-sm text-white/45">No notifications.</li>}
          </ol>
        </article>
      </div>
    </section>
  );
}
