"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Loader2, MessageCircle, Package } from "lucide-react";
import { useProjectNotificationRealtime } from "@/lib/realtime/useProjectNotificationRealtime";
import { Skeleton } from "@/components/ui";

interface CustomerProject {
  id: string;
  title: string;
  service_name: string;
  customer_visible_progress: number;
  customer_visible_status: string;
  deadline: string | null;
  completion: {
    id: string;
    status: string;
    completion_date: string;
    delivered_at: string | null;
  } | null;
  updates: Array<{ id: string; title: string; body: string; created_at: string }>;
  milestones: Array<{ id: string; title: string; status: string }>;
  deliverables: Array<{
    id: string;
    file_name: string;
    summary: string;
    version_number: number;
    submitted_at: string;
  }>;
  messages: Array<{
    id: string;
    sender_id: string;
    body: string;
    created_at: string;
  }>;
}

interface CustomerNotification {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

function isProjectList(value: unknown): value is { projects: CustomerProject[] } {
  return Boolean(
    value &&
      typeof value === "object" &&
      Array.isArray((value as { projects?: unknown }).projects)
  );
}

export function CustomerProjectsPanel({ projectId }: { projectId?: string }) {
  const [projects, setProjects] = useState<CustomerProject[]>([]);
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyProject, setBusyProject] = useState<string | null>(null);
  const [busyNotification, setBusyNotification] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [realtimeRefresh, setRealtimeRefresh] = useState(0);
  const realtimeStatus = useProjectNotificationRealtime(() =>
    setRealtimeRefresh((current) => current + 1)
  );

  useEffect(() => {
    let active = true;
    async function loadProjects() {
      try {
        const response = await fetch("/api/portals/customer/projects");
        const payload: unknown = await response.json();
        if (!response.ok || !isProjectList(payload)) {
          const message =
            payload &&
            typeof payload === "object" &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "Could not load your projects.";
          throw new Error(message);
        }

        const notificationResponse = await fetch("/api/portals/customer/notifications");
        const notificationData = await notificationResponse.json();
        if (!notificationResponse.ok) {
          throw new Error(notificationData.error ?? "Could not load project notifications.");
        }
        const details = await Promise.all(
          payload.projects.map(async (project) => {
            const detailResponse = await fetch(
              `/api/portals/customer/projects/${project.id}`
            );
            const detail: unknown = await detailResponse.json();
            if (!detailResponse.ok || !detail || typeof detail !== "object") {
              throw new Error("Could not load project messages.");
            }
            return { ...project, ...(detail as Partial<CustomerProject>) };
          })
        );
        if (active) {
          setProjects(details);
          setNotifications(notificationData.notifications ?? []);
        }
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load your projects.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProjects();
    return () => {
      active = false;
    };
  }, [realtimeRefresh]);

  const visibleProjects = projectId
    ? projects.filter((project) => project.id === projectId)
    : projects;

  async function sendMessage(projectId: string) {
    const body = drafts[projectId]?.trim();
    if (!body) return;
    setBusyProject(projectId);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/portals/customer/projects/${projectId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const payload: unknown = await response.json();
      if (!response.ok || !payload || typeof payload !== "object" || !("message" in payload)) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "Could not send your message.";
        throw new Error(message);
      }
      const newMessage = payload.message as CustomerProject["messages"][number];
      setProjects((current) =>
        current.map((project) =>
          project.id === projectId
            ? { ...project, messages: [...project.messages, newMessage] }
            : project
        )
      );
      setDrafts((current) => ({ ...current, [projectId]: "" }));
      setNotice("Your message was sent to the project team.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your message.");
    } finally {
      setBusyProject(null);
    }
  }

  async function markNotificationRead(notificationId: string) {
    const previousNotifications = notifications;
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === notificationId
          ? { ...notification, read_at: new Date().toISOString() }
          : notification
      )
    );
    setBusyNotification(notificationId);
    setError(null);
    try {
      const response = await fetch("/api/portals/customer/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationId }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update notification.");
    } catch (cause) {
      setNotifications(previousNotifications);
      setError(cause instanceof Error ? cause.message : "Could not update notification.");
    } finally {
      setBusyNotification(null);
    }
  }

  if (loading) {
    return (
      <div
        className="grid gap-4 md:grid-cols-2"
        role="status"
        aria-label="Loading project updates"
      >
        <span className="sr-only">Loading project updates…</span>
        <Skeleton className="h-52 rounded-2xl" />
        <Skeleton className="h-52 rounded-2xl" />
      </div>
    );
  }
  if (error && !projects.length) {
    return <p className="customer-form-error" role="alert">{error}</p>;
  }
  if (!projects.length || !visibleProjects.length) {
    if (projectId && projects.length) {
      return <p className="customer-empty-copy">This project is not available in your account.</p>;
    }
    return (
      <div className="customer-empty-state">
        <Package />
        <h3>No projects yet</h3>
        <p>Paid development services will appear here after Admin confirms fulfilment.</p>
      </div>
    );
  }

  return (
    <section className="space-y-5">
      {realtimeStatus !== "connected" && (
        <p className="text-xs text-amber-200" role="status">
          Live updates are unavailable. Refresh this page to load the latest data.
        </p>
      )}
      {notifications.length > 0 && (
        <aside className="customer-panel">
          <h2 className="mb-3 text-sm font-bold text-white">Project notifications</h2>
          <ul className="space-y-2">
            {notifications.slice(0, 5).map((notification) => (
              <li key={notification.id} className="rounded-lg bg-white/5 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{notification.title}</p>
                    <p className="mt-1 text-sm text-white/65">{notification.body}</p>
                    <time className="mt-1 block text-xs text-white/40">
                      {new Date(notification.created_at).toLocaleString()}
                    </time>
                  </div>
                  {!notification.read_at && (
                    <button
                      type="button"
                      disabled={busyNotification === notification.id}
                      onClick={() => void markNotificationRead(notification.id)}
                      className="shrink-0 rounded-lg border border-cyan-300/25 px-2 py-1 text-xs text-cyan-100 disabled:opacity-50"
                    >
                      {busyNotification === notification.id ? "Saving…" : "Mark read"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </aside>
      )}
      {error && <p className="customer-form-error" role="alert">{error}</p>}
      {notice && <p className="customer-toast" role="status">{notice}</p>}
      {visibleProjects.map((project) => (
        <article key={project.id} className="customer-panel">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                {project.service_name}
              </p>
              <h2 className="mt-1 text-lg font-bold text-white">
                <Link href={`/customer/projects/${project.id}`} className="hover:text-cyan-200">{project.title}</Link>
              </h2>
              <Link
                href={`/customer/messages/${project.id}`}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-cyan-200 hover:underline"
              >
                Message project team <MessageCircle className="h-3.5 w-3.5" />
              </Link>
              {project.deadline && (
                <p className="mt-1 text-xs text-white/55">
                  Target date: {new Date(project.deadline).toLocaleDateString()}
                </p>
              )}
              {project.completion && (
                <p className="mt-2 text-xs text-emerald-200/80">
                  Super Admin approved · completed{" "}
                  {new Date(`${project.completion.completion_date}T00:00:00`).toLocaleDateString()}
                  {project.completion.delivered_at
                    ? ` · delivered ${new Date(project.completion.delivered_at).toLocaleDateString()}`
                    : " · approved deliverables are ready"}
                </p>
              )}
            </div>
            <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-xs font-semibold text-cyan-200">
              {project.customer_visible_status.replace(/_/g, " ")}
            </span>
          </div>

          <div className="mt-5">
            <div className="flex justify-between text-xs text-white/70">
              <span>Approved project progress</span>
              <span>{project.customer_visible_progress}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-cyan-300"
                style={{ width: `${project.customer_visible_progress}%` }}
              />
            </div>
          </div>

          {project.milestones.length > 0 && (
            <ol className="mt-5 grid gap-2 sm:grid-cols-2">
              {project.milestones.map((milestone) => (
                <li key={milestone.id} className="rounded-lg bg-white/5 px-3 py-2 text-sm">
                  <span className="text-white/85">{milestone.title}</span>
                  <span className="ml-2 text-xs text-cyan-200/75">
                    {milestone.status.replace(/_/g, " ")}
                  </span>
                </li>
              ))}
            </ol>
          )}

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-sm font-bold text-white">Approved updates</h3>
              {project.updates.length ? (
                <ul className="space-y-3">
                  {project.updates.map((update) => (
                    <li key={update.id} className="rounded-xl bg-white/5 p-3">
                      <p className="font-semibold text-white">{update.title}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-white/70">
                        {update.body}
                      </p>
                      <time className="mt-2 block text-xs text-white/45">
                        {new Date(update.created_at).toLocaleString()}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-white/50">No approved updates yet.</p>
              )}
            </div>
            <div>
              <h3 className="mb-3 text-sm font-bold text-white">Approved deliverables</h3>
              {project.deliverables.length ? (
                <ul className="space-y-2">
                  {project.deliverables.map((file) => (
                    <li key={file.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/5 p-3">
                      <div>
                        <p className="text-sm font-semibold text-white">{file.file_name}</p>
                        <p className="text-xs text-white/50">
                          Version {file.version_number} · {new Date(file.submitted_at).toLocaleDateString()}
                        </p>
                      </div>
                      <a
                        href={`/api/portals/customer/projects/${project.id}/deliverables/${file.id}`}
                        className="rounded-lg border border-white/10 p-2 text-cyan-200 hover:bg-white/10"
                        aria-label={`Download ${file.file_name}`}
                      >
                        <Download className="h-4 w-4" />
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-white/50">No approved files are available yet.</p>
              )}
            </div>
          </div>

          <div className="mt-5 border-t border-white/10 pt-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
              <MessageCircle className="h-4 w-4 text-cyan-300" />
              Project messages
            </h3>
            <div className="max-h-56 space-y-2 overflow-y-auto">
              {project.messages.map((message) => (
                <div key={message.id} className="rounded-lg bg-white/5 p-3 text-sm text-white/75">
                  <p className="whitespace-pre-wrap">{message.body}</p>
                  <time className="mt-1 block text-xs text-white/40">
                    {new Date(message.created_at).toLocaleString()}
                  </time>
                </div>
              ))}
              {!project.messages.length && (
                <p className="text-sm text-white/50">No messages yet.</p>
              )}
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <textarea
                value={drafts[project.id] ?? ""}
                onChange={(event) =>
                  setDrafts((current) => ({ ...current, [project.id]: event.target.value }))
                }
                maxLength={4000}
                rows={2}
                placeholder="Ask a question or share project information"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white"
              />
              <button
                type="button"
                disabled={busyProject === project.id || !drafts[project.id]?.trim()}
                onClick={() => void sendMessage(project.id)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"
              >
                {busyProject === project.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Send message
              </button>
            </div>
          </div>
        </article>
      ))}
    </section>
  );
}
