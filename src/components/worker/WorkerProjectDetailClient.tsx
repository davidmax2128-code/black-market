"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { WorkerCompletionSubmitForm } from "@/components/worker/WorkerCompletionSubmitForm";

interface ProjectData {
  project: {
    id: string;
    customer_id: string;
    title: string;
    order_id: string;
    customer_name: string;
    customer_email: string;
    customer_phone: string | null;
    customer_phone_status: string;
    project_category: string;
    service_name: string;
    customer_requirements: string;
    admin_instructions: string;
    progress_percent: number;
    status: string;
    priority: string;
    deadline: string | null;
    assigned_at: string | null;
  };
  requirements: {
    technical_requirements: string;
    service_details: Record<string, unknown>;
    approved_changes: unknown[];
  } | null;
  customerAttachments: Array<{ id: string; fileName: string; kind: string; uploadedAt: string; url: string }>;
  tasks: Array<{
    id: string;
    title: string;
    description: string;
    required_deliverable: string;
    admin_instructions: string;
    status: string;
    deadline: string | null;
  }>;
  milestones: Array<{ id: string; title: string; status: string; customer_visible: boolean }>;
  deliverables: Array<{
    id: string;
    file_name: string;
    summary: string;
    review_status: string;
    version_number: number;
    submitted_at: string;
  }>;
  messages: Array<{
    id: string;
    sender_id: string;
    message_type: string;
    body: string;
    created_at: string;
  }>;
}

export function WorkerProjectDetailClient({ projectId }: { projectId: string }) {
  const [data, setData] = useState<ProjectData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    fetch(`/api/portals/worker/projects/${projectId}`)
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load project.");
        if (active) setData(payload);
      })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load project.");
      });
    return () => {
      active = false;
    };
  }, [projectId, refreshKey]);

  if (error) return <p className="text-sm text-rose-300" role="alert">{error}</p>;
  if (!data) return <p className="text-sm text-white/60">Loading project…</p>;

  const { project } = data;
  return (
    <div className="space-y-5">
      <Link href="/worker" className="text-sm text-cyan-200 hover:underline">← All projects</Link>
      <section className="nexora-card rounded-2xl p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">{project.service_name} · {project.priority}</p>
        <h1 className="mt-1 text-2xl font-bold text-white">{project.title}</h1>
        <p className="mt-2 text-sm text-white/55">
          {project.status.replace(/_/g, " ")}
          {project.deadline ? ` · Due ${new Date(project.deadline).toLocaleDateString()}` : ""}
        </p>
        <p className="mt-2 text-xs text-white/45">
          Order {project.order_id} · Assigned {project.assigned_at ? new Date(project.assigned_at).toLocaleDateString() : "—"}
        </p>
        <p className="mt-1 text-xs text-white/45">Category: {project.project_category}</p>
        {project.status === "IN_REVIEW" && (
          <p className="mt-4 rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100/85" role="status">
            Your completion is submitted and awaiting Super Admin review.
          </p>
        )}
        {project.status === "APPROVED" && (
          <p className="mt-4 rounded-lg border border-emerald-300/20 bg-emerald-300/5 p-3 text-sm text-emerald-100/85" role="status">
            Your work was approved. Customer delivery is still pending.
          </p>
        )}
        <div className="mt-5">
          <div className="flex justify-between text-xs text-white/65"><span>Task-derived progress</span><span>{project.progress_percent}%</span></div>
          <div className="mt-2 h-2 rounded-full bg-white/10">
            <div className="h-full rounded-full bg-cyan-300" style={{ width: `${project.progress_percent}%` }} />
          </div>
        </div>
        {project.customer_requirements && (
          <div className="mt-5"><h2 className="text-xs font-bold uppercase text-white/55">Customer requirements</h2><p className="mt-2 whitespace-pre-wrap text-sm text-white/75">{project.customer_requirements}</p></div>
        )}
        {data.requirements?.technical_requirements && (
          <div className="mt-4"><h2 className="text-xs font-bold uppercase text-white/55">Technical requirements</h2><p className="mt-2 whitespace-pre-wrap text-sm text-white/75">{data.requirements.technical_requirements}</p></div>
        )}
        {data.requirements && Object.keys(data.requirements.service_details).length > 0 && (
          <div className="mt-4">
            <h2 className="text-xs font-bold uppercase text-white/55">Purchase details</h2>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-xs text-white/70">
              {JSON.stringify(data.requirements.service_details, null, 2)}
            </pre>
          </div>
        )}
        {data.requirements?.approved_changes.length ? (
          <div className="mt-4">
            <h2 className="text-xs font-bold uppercase text-white/55">Approved changes</h2>
            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-xs text-white/70">
              {JSON.stringify(data.requirements.approved_changes, null, 2)}
            </pre>
          </div>
        ) : null}
        {data.customerAttachments.length > 0 && (
          <div className="mt-4">
            <h2 className="text-xs font-bold uppercase text-white/55">Customer reference files</h2>
            <ul className="mt-2 flex flex-wrap gap-3">
              {data.customerAttachments.map((file) => (
                <li key={file.id}><a href={file.url} className="text-sm text-cyan-200 underline">{file.fileName} · {file.kind}</a></li>
              ))}
            </ul>
          </div>
        )}
        {project.admin_instructions && (
          <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/5 p-4"><h2 className="text-xs font-bold uppercase text-amber-200">Internal instructions</h2><p className="mt-2 whitespace-pre-wrap text-sm text-white/75">{project.admin_instructions}</p></div>
        )}
      </section>

      <section className="nexora-card rounded-2xl p-5">
        <h2 className="font-bold text-white">Customer contact</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-white/45">Customer</dt>
            <dd className="mt-1 text-white/80">{project.customer_name}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-white/45">Customer ID</dt>
            <dd className="mt-1 break-all font-mono text-xs leading-relaxed text-white/80">{project.customer_id}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Business email</dt>
            <dd className="mt-1 break-all text-white/80">{project.customer_email}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Customer phone</dt>
            <dd className="mt-1 text-white/80">
              {project.customer_phone ?? "Not verified by the customer"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Phone status</dt>
            <dd className="mt-1 text-white/80">
              {project.customer_phone_status === "VERIFIED"
                ? "Verified"
                : project.customer_phone_status === "SAVED_UNVERIFIED"
                  ? "Saved · not verified"
                  : "No number saved"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Project ID</dt>
            <dd className="mt-1 text-white/80">{project.id}</dd>
          </div>
          <div>
            <dt className="text-xs text-white/45">Order ID</dt>
            <dd className="mt-1 text-white/80">{project.order_id}</dd>
          </div>
        </dl>
      </section>

      <section className="nexora-card space-y-3 rounded-2xl p-5">
        <h2 className="font-bold text-white">Tasks</h2>
        {data.tasks.map((task) => (
          <article key={task.id} className="rounded-xl bg-white/5 p-4">
            <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold text-white">{task.title}</h3><span className="text-xs text-cyan-200">{task.status.replace(/_/g, " ")}</span></div>
            {task.description && <p className="mt-2 whitespace-pre-wrap text-sm text-white/65">{task.description}</p>}
            {task.required_deliverable && <p className="mt-2 text-sm text-white/65"><strong>Deliverable:</strong> {task.required_deliverable}</p>}
            {task.admin_instructions && <p className="mt-2 whitespace-pre-wrap text-sm text-amber-100/70">{task.admin_instructions}</p>}
          </article>
        ))}
        {!data.tasks.length && <p className="text-sm text-white/50">Admin has not added tasks yet.</p>}
      </section>

      <section className="nexora-card space-y-3 rounded-2xl p-5">
        <h2 className="font-bold text-white">Submitted deliverables</h2>
        {data.deliverables.map((file) => (
          <a key={file.id} href={`/api/portals/worker/deliverables/${file.id}`} className="flex justify-between gap-3 rounded-lg bg-white/5 p-3 text-sm">
            <span className="text-white">{file.file_name} · v{file.version_number}</span>
            <span className="text-cyan-200">{file.review_status.replace(/_/g, " ")}</span>
          </a>
        ))}
        {!data.deliverables.length && <p className="text-sm text-white/50">No files submitted yet.</p>}
        <Link href="/worker/deliverables" className="inline-flex text-sm text-cyan-200 hover:underline">Upload a deliverable</Link>
      </section>

      {["ASSIGNED", "IN_PROGRESS"].includes(project.status) && (
        <WorkerCompletionSubmitForm
          projectId={project.id}
          tasks={data.tasks}
          onSubmitted={() => setRefreshKey((current) => current + 1)}
        />
      )}

      <section className="nexora-card space-y-3 rounded-2xl p-5">
        <h2 className="font-bold text-white">Milestones and messages</h2>
        {data.milestones.filter((item) => item.customer_visible).map((milestone) => (
          <p key={milestone.id} className="text-sm text-white/70">{milestone.title} · {milestone.status.replace(/_/g, " ")}</p>
        ))}
        {data.messages.map((message) => (
          <p key={message.id} className="rounded-lg bg-white/5 p-3 text-sm text-white/75">{message.body}</p>
        ))}
        <Link href={`/worker/messages/${project.id}`} className="inline-flex text-sm text-cyan-200 hover:underline">Open project messages</Link>
      </section>
    </div>
  );
}
