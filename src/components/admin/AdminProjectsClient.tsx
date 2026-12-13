"use client";

import { useEffect, useState } from "react";

interface Worker {
  id: string;
  full_name: string;
  email: string;
  employee: { employee_code: string; department: string } | null;
}

interface QueueItem {
  id: string;
  order_id: string;
  payment_verified_at: string;
  order: {
    status: string;
    service_type: string;
    service_details: Record<string, unknown> | null;
  } | null;
  product: { name: string; slug: string } | null;
  customer: { full_name: string; email: string } | null;
  customerAttachments: Array<{ id: string; file_name: string; kind: string; created_at: string }>;
}

interface Project {
  id: string;
  title: string;
  service_name: string;
  assigned_worker_id: string | null;
  worker: Worker | null;
  status: string;
  progress_percent: number;
  customer_visible_progress: number;
  customer_visible_status: string;
  deadline: string | null;
  priority: string;
  messages: Array<{
    id: string;
    body: string;
    message_type: string;
    created_at: string;
    sender: { full_name: string; email: string } | null;
  }>;
}

interface Deliverable {
  id: string;
  file_name: string;
  summary: string;
  review_status: string;
  file_size_bytes: number;
  project: { id: string; title: string } | null;
  worker: { full_name: string; email: string } | null;
  scan: { status: string; scan_message: string } | null;
}

interface CustomerUpdate {
  id: string;
  title: string;
  body: string;
  project: { id: string; title: string } | null;
}

interface AdminNotification {
  id: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export function AdminProjectsClient({
  initialProjectId = "",
  canSetCompensation = false,
}: {
  initialProjectId?: string;
  canSetCompensation?: boolean;
}) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [updates, setUpdates] = useState<CustomerUpdate[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [assignees, setAssignees] = useState<Record<string, string>>({});
  const [priorities, setPriorities] = useState<Record<string, string>>({});
  const [instructions, setInstructions] = useState<Record<string, string>>({});
  const [deadlines, setDeadlines] = useState<Record<string, string>>({});
  const [compensationModels, setCompensationModels] = useState<
    Record<string, "PROJECT" | "MILESTONE" | "HOURLY" | "CUSTOM">
  >({});
  const [compensationAmounts, setCompensationAmounts] = useState<
    Record<string, string>
  >({});
  const [compensationTerms, setCompensationTerms] = useState<
    Record<string, string>
  >({});
  const [tasks, setTasks] = useState<Record<string, string>>({});
  const [reassignmentReasons, setReassignmentReasons] = useState<Record<string, string>>({});
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [messageDrafts, setMessageDrafts] = useState<Record<string, string>>({});
  const [messageTypes, setMessageTypes] = useState<Record<string, "CUSTOMER" | "ADMIN_WORKER" | "INTERNAL">>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const [projectsResponse, deliverablesResponse, updatesResponse, notificationsResponse] = await Promise.all([
      fetch("/api/admin/projects"),
      fetch("/api/admin/projects/deliverables"),
      fetch("/api/admin/projects/updates"),
      fetch("/api/admin/projects/notifications"),
    ]);
    const [projectsPayload, deliverablesPayload, updatesPayload, notificationsPayload] = await Promise.all([
      projectsResponse.json(),
      deliverablesResponse.json(),
      updatesResponse.json(),
      notificationsResponse.json(),
    ]);
    if (!projectsResponse.ok || !deliverablesResponse.ok || !updatesResponse.ok || !notificationsResponse.ok) {
      throw new Error(
        projectsPayload.error ??
          deliverablesPayload.error ??
          updatesPayload.error ??
          notificationsPayload.error ??
          "Could not load project operations."
      );
    }
    setQueue(projectsPayload.queue ?? []);
    setProjects(projectsPayload.projects ?? []);
    setWorkers(projectsPayload.workers ?? []);
    setDeliverables(deliverablesPayload.deliverables ?? []);
    setUpdates(updatesPayload.updates ?? []);
    setNotifications(notificationsPayload.notifications ?? []);
  }

  useEffect(() => {
    void load().catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load projects."));
  }, []);

  useEffect(() => {
    if (!initialProjectId || !projects.some((project) => project.id === initialProjectId)) return;
    document.getElementById(`admin-project-${initialProjectId}`)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [initialProjectId, projects]);

  async function request(
    key: string,
    path: string,
    method: string,
    body: Record<string, unknown>
  ) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The operation failed.");
      setNotice("Project records updated.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The operation failed.");
    } finally {
      setBusy(null);
    }
  }

  const dateToIso = (value: string) =>
    value ? new Date(`${value}T23:59:59.000Z`).toISOString() : null;

  return (
    <div className="space-y-8">
      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200" role="status">{notice}</p>}
      {notifications.length > 0 && (
        <section className="nexora-card space-y-3 rounded-2xl p-5">
          <h2 className="font-bold text-white">Project notifications</h2>
          {notifications.slice(0, 8).map((notification) => (
            <article key={notification.id} className="flex items-start justify-between gap-3 rounded-lg bg-white/5 p-3">
              <div>
                <p className="text-sm font-semibold text-white">{notification.title}</p>
                <p className="mt-1 text-sm text-white/65">{notification.body}</p>
                <time className="mt-1 block text-xs text-white/40">{new Date(notification.created_at).toLocaleString()}</time>
              </div>
              {!notification.read_at && (
                <button
                  type="button"
                  onClick={() => void request(notification.id, "/api/admin/projects/notifications", "PATCH", { notificationId: notification.id })}
                  className="shrink-0 rounded-lg border border-cyan-300/25 px-2 py-1 text-xs text-cyan-100"
                >
                  Mark read
                </button>
              )}
            </article>
          ))}
        </section>
      )}

      <section className="space-y-4">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">PAYMENT VERIFIED</p>
          <h2 className="text-xl font-bold text-white">Orders awaiting assignment</h2>
        </header>
        {queue.map((item) => (
          <article key={item.id} className="nexora-card space-y-4 rounded-2xl p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h3 className="font-bold text-white">{item.product?.name ?? "Development service"}</h3>
                <p className="mt-1 text-sm text-white/65">
                  {item.customer?.full_name ?? "Customer"} · {item.customer?.email ?? "—"}
                </p>
                <p className="mt-1 text-xs text-white/45">
                  Order {item.order_id.slice(0, 8)} · {item.order?.status ?? "—"} · verified {new Date(item.payment_verified_at).toLocaleString()}
                </p>
                {item.order?.service_type && (
                  <p className="mt-1 text-xs text-white/55">Service type: {item.order.service_type}</p>
                )}
                {item.order?.service_details && Object.keys(item.order.service_details).length > 0 && (
                  <details className="mt-3 rounded-lg bg-black/20 p-3">
                    <summary className="cursor-pointer text-xs font-semibold text-cyan-100">Review customer requirements</summary>
                    <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-xs text-white/70">
                      {JSON.stringify(item.order.service_details, null, 2)}
                    </pre>
                  </details>
                )}
              </div>
            </div>
            {item.customerAttachments?.length > 0 && (
              <div className="rounded-lg bg-white/5 p-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-white/60">Customer reference files</p>
                <ul className="mt-2 flex flex-wrap gap-3">
                  {item.customerAttachments.map((file) => (
                    <li key={file.id}>
                      <a
                        href={`/api/admin/projects/orders/${item.order_id}/files/${file.id}`}
                        className="text-sm text-cyan-200 underline"
                      >
                        {file.file_name} · {file.kind}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {canSetCompensation ? (
              <>
              <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-white/60">
                Assign worker
                <select
                  value={assignees[item.order_id] ?? ""}
                  onChange={(event) => setAssignees((current) => ({ ...current, [item.order_id]: event.target.value }))}
                  className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
                >
                  <option value="">Choose active worker</option>
                  {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.full_name} · {worker.employee?.employee_code ?? worker.email}</option>)}
                </select>
              </label>
              <label className="text-xs text-white/60">
                Priority
                <select
                  value={priorities[item.order_id] ?? "NORMAL"}
                  onChange={(event) => setPriorities((current) => ({ ...current, [item.order_id]: event.target.value }))}
                  className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
                >
                  {["LOW", "NORMAL", "HIGH", "URGENT"].map((priority) => <option key={priority}>{priority}</option>)}
                </select>
              </label>
              <label className="text-xs text-white/60">
                Target date (optional)
                <input type="date" value={deadlines[item.order_id] ?? ""} onChange={(event) => setDeadlines((current) => ({ ...current, [item.order_id]: event.target.value }))} className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white" />
              </label>
              <label className="text-xs text-white/60">
                Internal instructions (optional)
                <input value={instructions[item.order_id] ?? ""} maxLength={4000} onChange={(event) => setInstructions((current) => ({ ...current, [item.order_id]: event.target.value }))} className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white" />
              </label>
              <label className="text-xs text-white/60">
                Compensation model
                <select
                  value={compensationModels[item.order_id] ?? "PROJECT"}
                  onChange={(event) =>
                    setCompensationModels((current) => ({
                      ...current,
                      [item.order_id]:
                        event.target.value === "MILESTONE" ||
                        event.target.value === "HOURLY" ||
                        event.target.value === "CUSTOM"
                          ? event.target.value
                          : "PROJECT",
                    }))
                  }
                  className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
                >
                  <option value="PROJECT">Fixed project amount</option>
                  <option value="MILESTONE">Milestone-based amount</option>
                  <option value="HOURLY">Hourly amount / approved estimate</option>
                  <option value="CUSTOM">Custom agreed amount</option>
                </select>
              </label>
              <label className="text-xs text-white/60">
                Agreed compensation (INR)
                <input
                  type="number"
                  min="0.01"
                  max="20000000"
                  step="0.01"
                  required
                  value={compensationAmounts[item.order_id] ?? ""}
                  onChange={(event) =>
                    setCompensationAmounts((current) => ({
                      ...current,
                      [item.order_id]: event.target.value,
                    }))
                  }
                  className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
                />
              </label>
              <label className="text-xs text-white/60 sm:col-span-2">
                Compensation terms (optional)
                <input
                  value={compensationTerms[item.order_id] ?? ""}
                  maxLength={1000}
                  placeholder="For milestone/hourly terms, describe the agreed basis"
                  onChange={(event) =>
                    setCompensationTerms((current) => ({
                      ...current,
                      [item.order_id]: event.target.value,
                    }))
                  }
                  className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
                />
                <span className="mt-1 block text-amber-200/75">
                  Compensation is recorded separately from customer payment.
                  Super Admin approval is required before a claim becomes eligible.
                </span>
              </label>
            </div>
            <button
              type="button"
              disabled={
                busy === item.order_id ||
                !assignees[item.order_id] ||
                !Number.isFinite(
                  Math.round(Number(compensationAmounts[item.order_id]) * 100)
                ) ||
                Math.round(Number(compensationAmounts[item.order_id]) * 100) < 1
              }
              onClick={() => void request(item.order_id, "/api/admin/projects", "POST", {
                orderId: item.order_id,
                workerId: assignees[item.order_id],
                priority: priorities[item.order_id] ?? "NORMAL",
                deadline: dateToIso(deadlines[item.order_id] ?? ""),
                adminInstructions: instructions[item.order_id] ?? "",
                compensationModel: compensationModels[item.order_id] ?? "PROJECT",
                compensationAmountCents: Math.round(
                  Number(compensationAmounts[item.order_id]) * 100
                ),
                compensationTerms: compensationTerms[item.order_id] ?? "",
              })}
              className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"
            >
              {busy === item.order_id ? "Assigning…" : "Assign verified order"}
            </button>
              </>
            ) : (
              <p className="rounded-xl border border-amber-300/20 bg-amber-300/[0.05] p-3 text-sm text-amber-100/80">
                Worker compensation and new assignments require Super Admin authorization.
              </p>
            )}
          </article>
        ))}
        {!queue.length && <p className="nexora-card rounded-xl p-5 text-sm text-white/55">No verified development orders are waiting for assignment.</p>}
      </section>

      <section className="space-y-4">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">DELIVERY MANAGEMENT</p>
          <h2 className="text-xl font-bold text-white">Active projects</h2>
        </header>
        {projects.map((project) => (
          <article id={`admin-project-${project.id}`} key={project.id} className="nexora-card scroll-mt-24 space-y-4 rounded-2xl p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <h3 className="font-bold text-white">{project.title}</h3>
                <p className="mt-1 text-sm text-white/55">{project.service_name} · {project.worker?.full_name ?? "Unassigned"} · {project.status.replace(/_/g, " ")}</p>
              </div>
              <span className="text-sm text-cyan-200">{project.progress_percent}% task progress</span>
            </div>
            <div className="h-2 rounded-full bg-white/10">
              <div className="h-full rounded-full bg-cyan-300" style={{ width: `${project.progress_percent}%` }} />
            </div>
            {project.assigned_worker_id && (
              <>
                <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto]">
                  <select value={assignees[project.id] ?? project.assigned_worker_id} onChange={(event) => setAssignees((current) => ({ ...current, [project.id]: event.target.value }))} className="rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white">
                    {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.full_name}</option>)}
                  </select>
                  <input value={reassignmentReasons[project.id] ?? ""} onChange={(event) => setReassignmentReasons((current) => ({ ...current, [project.id]: event.target.value }))} placeholder="Reason if reassigning" maxLength={2000} className="rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white" />
                  <button type="button" disabled={busy === `reassign-${project.id}`} onClick={() => void request(`reassign-${project.id}`, "/api/admin/projects", "PATCH", { projectId: project.id, workerId: assignees[project.id] ?? project.assigned_worker_id, reason: reassignmentReasons[project.id] ?? "" })} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-white disabled:opacity-50">Reassign</button>
                </div>
                <form
                  className="grid gap-3 sm:grid-cols-[1fr_auto]"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const title = tasks[project.id]?.trim();
                    if (title) void request(`task-${project.id}`, "/api/admin/projects/tasks", "POST", { projectId: project.id, title });
                  }}
                >
                  <input value={tasks[project.id] ?? ""} onChange={(event) => setTasks((current) => ({ ...current, [project.id]: event.target.value }))} placeholder="Add a required task" maxLength={160} className="rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white" />
                  <button type="submit" disabled={busy === `task-${project.id}`} className="rounded-lg border border-cyan-300/25 px-3 py-2 text-xs text-cyan-100 disabled:opacity-50">Add task</button>
                </form>
                <div className="space-y-3 rounded-xl bg-white/5 p-4">
                  <h4 className="text-sm font-semibold text-white">Project communication</h4>
                  <div className="max-h-40 space-y-2 overflow-y-auto">
                    {(project.messages ?? []).slice(-8).map((message) => (
                      <p key={message.id} className="rounded-lg bg-black/20 p-2 text-sm text-white/75">
                        <span className="mr-2 text-xs text-cyan-100/60">{message.sender?.full_name ?? message.message_type}</span>
                        {message.body}
                      </p>
                    ))}
                    {!project.messages?.length && <p className="text-xs text-white/45">No messages yet.</p>}
                  </div>
                  <form
                    className="grid gap-2 sm:grid-cols-[auto_1fr_auto]"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const body = messageDrafts[project.id]?.trim();
                      if (body) void request(`message-${project.id}`, "/api/admin/projects/messages", "POST", {
                        projectId: project.id,
                        messageType: messageTypes[project.id] ?? "ADMIN_WORKER",
                        body,
                      }).then(() => setMessageDrafts((current) => ({ ...current, [project.id]: "" })));
                    }}
                  >
                    <select value={messageTypes[project.id] ?? "ADMIN_WORKER"} onChange={(event) => setMessageTypes((current) => ({ ...current, [project.id]: event.target.value as "CUSTOMER" | "ADMIN_WORKER" | "INTERNAL" }))} className="rounded-lg border border-white/10 bg-[#070B14] px-2 py-2 text-xs text-white">
                      <option value="ADMIN_WORKER">Worker team</option>
                      <option value="CUSTOMER">Customer-visible</option>
                      <option value="INTERNAL">Admin-only note</option>
                    </select>
                    <input value={messageDrafts[project.id] ?? ""} onChange={(event) => setMessageDrafts((current) => ({ ...current, [project.id]: event.target.value }))} maxLength={4000} placeholder="Write an instruction or customer update" className="rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white" />
                    <button type="submit" disabled={busy === `message-${project.id}`} className="rounded-lg border border-cyan-300/25 px-3 py-2 text-xs text-cyan-100 disabled:opacity-50">Send</button>
                  </form>
                </div>
              </>
            )}
            {project.status !== "COMPLETED" && (
              <button type="button" disabled={busy === `complete-${project.id}`} onClick={() => void request(`complete-${project.id}`, "/api/admin/projects/complete", "POST", { projectId: project.id })} className="rounded-lg border border-emerald-300/30 px-3 py-2 text-xs text-emerald-200 disabled:opacity-50">Complete after all tasks and deliverables are approved</button>
            )}
          </article>
        ))}
        {!projects.length && <p className="text-sm text-white/55">No projects have been assigned yet.</p>}
      </section>

      <section className="space-y-4">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">ADMIN REVIEW REQUIRED</p>
          <h2 className="text-xl font-bold text-white">Submitted deliverables</h2>
        </header>
        {deliverables.map((item) => (
          <article key={item.id} className="nexora-card space-y-3 rounded-xl p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-white">{item.file_name}</h3>
                <p className="text-sm text-white/55">{item.project?.title} · {item.worker?.full_name} · {(item.file_size_bytes / 1048576).toFixed(1)} MB</p>
                {item.summary && <p className="mt-2 text-sm text-white/70">{item.summary}</p>}
              </div>
              <a href={`/api/admin/projects/deliverables/${item.id}`} className="text-sm text-cyan-200 underline">Download / inspect</a>
            </div>
            <p className="text-xs text-amber-200/80">
              Scan status: {item.scan?.status ?? "NOT_CONFIGURED"} — {item.scan?.scan_message ?? "No malware scanning provider is configured; review manually."}
            </p>
            <label className="block text-xs text-white/60">
              Review reason (required for revision/rejection)
              <input value={reviewReasons[item.id] ?? ""} onChange={(event) => setReviewReasons((current) => ({ ...current, [item.id]: event.target.value }))} maxLength={2000} className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white" />
            </label>
            <div className="flex flex-wrap gap-2">
              {(["APPROVED", "REVISION_REQUIRED", "REJECTED"] as const).map((decision) => (
                <button key={decision} type="button" disabled={busy === `${item.id}-${decision}`} onClick={() => void request(`${item.id}-${decision}`, "/api/admin/projects/deliverables", "PATCH", { deliverableId: item.id, decision, reason: reviewReasons[item.id] ?? "" })} className={`rounded-lg px-3 py-2 text-xs font-semibold ${decision === "APPROVED" ? "bg-emerald-400/15 text-emerald-200" : "bg-amber-400/10 text-amber-100"}`}>
                  {decision.replace(/_/g, " ")}
                </button>
              ))}
            </div>
          </article>
        ))}
        {!deliverables.length && <p className="text-sm text-white/55">No deliverables are waiting for review.</p>}
      </section>

      <section className="space-y-4">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">CUSTOMER VISIBILITY</p>
          <h2 className="text-xl font-bold text-white">Progress updates awaiting approval</h2>
        </header>
        {updates.map((update) => (
          <article key={update.id} className="nexora-card rounded-xl p-5">
            <h3 className="font-semibold text-white">{update.title}</h3>
            <p className="text-xs text-cyan-100/70">{update.project?.title}</p>
            <p className="mt-2 whitespace-pre-wrap text-sm text-white/70">{update.body}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={busy === update.id} onClick={() => void request(update.id, "/api/admin/projects/updates", "PATCH", { updateId: update.id, approved: true })} className="rounded-lg bg-emerald-400/15 px-3 py-2 text-xs text-emerald-200">Approve and publish</button>
              <button type="button" disabled={busy === update.id} onClick={() => void request(update.id, "/api/admin/projects/updates", "PATCH", { updateId: update.id, approved: false })} className="rounded-lg bg-rose-400/10 px-3 py-2 text-xs text-rose-200">Reject</button>
            </div>
          </article>
        ))}
        {!updates.length && <p className="text-sm text-white/55">No customer-visible updates awaiting approval.</p>}
      </section>
    </div>
  );
}
