"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface WorkerTask {
  id: string;
  title: string;
  status: string;
  deadline: string | null;
}

interface WorkerMilestone {
  id: string;
  title: string;
  status: string;
}

interface WorkerProject {
  id: string;
  customer_id: string;
  title: string;
  customer_requirements: string;
  progress_percent: number;
  status: string;
  deadline: string | null;
  service_name: string;
  project_category: string;
  priority: string;
  admin_instructions: string;
  tasks: WorkerTask[];
  milestones: WorkerMilestone[];
}

function parseProjects(payload: unknown): WorkerProject[] {
  if (
    !payload ||
    typeof payload !== "object" ||
    !Array.isArray((payload as { projects?: unknown }).projects)
  ) {
    throw new Error("The project list response was invalid.");
  }
  return (payload as { projects: WorkerProject[] }).projects;
}

export function WorkerProjectsClient() {
  const [projects, setProjects] = useState<WorkerProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadProjects() {
      try {
        const response = await fetch("/api/portals/worker/projects");
        const payload: unknown = await response.json();
        if (!response.ok) {
          const message =
            payload &&
            typeof payload === "object" &&
            "error" in payload &&
            typeof payload.error === "string"
              ? payload.error
              : "Unable to load assigned projects.";
          throw new Error(message);
        }
        const assignedProjects = parseProjects(payload);
        if (active) setProjects(assignedProjects);
      } catch (error) {
        if (active) {
          setLoadingError(
            error instanceof Error ? error.message : "Unable to load assigned projects."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProjects();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <section className="nexora-card rounded-2xl p-6 text-sm text-[#F8FAFC]/70" aria-live="polite">
        Loading your assigned projects…
      </section>
    );
  }
  if (loadingError) {
    return (
      <section className="nexora-card rounded-2xl p-6" role="alert">
        <h2 className="font-bold text-[#F8FAFC]">Projects could not be loaded</h2>
        <p className="mt-2 text-sm text-rose-300">{loadingError}</p>
      </section>
    );
  }
  if (!projects.length) {
    return (
      <section className="nexora-card rounded-2xl p-6 text-sm text-[#F8FAFC]/70">
        No projects have been assigned to you yet.
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#F8FAFC]">Assigned projects</h2>
        <p className="mt-1 text-sm text-[#F8FAFC]/60">
          Project progress is calculated from approved task work; it cannot be edited directly.
        </p>
      </div>
      <div className="grid gap-4">
        {projects.map((project) => (
          <article key={project.id} className="nexora-card rounded-2xl p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  {project.service_name} · {project.priority}
                </p>
                <h3 className="mt-1 font-bold text-[#F8FAFC]">
                  <Link href={`/worker/projects/${project.id}`} className="hover:text-[#22D3EE]">
                    {project.title}
                  </Link>
                </h3>
                {project.deadline && (
                  <p className="mt-1 text-xs text-[#F8FAFC]/55">
                    Due {new Date(project.deadline).toLocaleDateString()}
                  </p>
                )}
                <p className="mt-1 break-all font-mono text-[10px] leading-relaxed text-[#F8FAFC]/45">
                  Customer ID {project.customer_id}
                </p>
              </div>
              <span className="rounded-full border border-[#22D3EE]/25 bg-[#22D3EE]/10 px-3 py-1 text-xs font-semibold text-[#22D3EE]">
                {project.status.replace(/_/g, " ")}
              </span>
            </div>

            <div className="mt-5">
              <div className="flex justify-between text-xs text-[#F8FAFC]/70">
                <span>Approved task progress</span>
                <span>{project.progress_percent}%</span>
              </div>
              <div
                className="mt-2 h-2 overflow-hidden rounded-full bg-white/10"
                role="progressbar"
                aria-valuenow={project.progress_percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${project.title} progress`}
              >
                <div
                  className="h-full rounded-full bg-[#22D3EE]"
                  style={{ width: `${project.progress_percent}%` }}
                />
              </div>
            </div>

            {project.customer_requirements && (
              <div className="mt-5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#F8FAFC]/60">
                  Customer requirements
                </h4>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#F8FAFC]/75">
                  {project.customer_requirements}
                </p>
              </div>
            )}
            {project.admin_instructions && (
              <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/5 p-4">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                  Internal instructions
                </h4>
                <p className="mt-2 whitespace-pre-wrap text-sm text-[#F8FAFC]/75">
                  {project.admin_instructions}
                </p>
              </div>
            )}

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#F8FAFC]/60">
                  Tasks ({project.tasks.length})
                </h4>
                {project.tasks.length ? (
                  <ul className="space-y-2">
                    {project.tasks.map((task) => (
                      <li
                        key={task.id}
                        className="flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-sm"
                      >
                        <span className="text-[#F8FAFC]/80">{task.title}</span>
                        <span className="shrink-0 text-xs text-[#22D3EE]">
                          {task.status.replace(/_/g, " ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-[#F8FAFC]/50">Tasks have not been added yet.</p>
                )}
              </div>
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#F8FAFC]/60">
                  Milestones
                </h4>
                {project.milestones.length ? (
                  <ol className="space-y-2">
                    {project.milestones.map((milestone) => (
                      <li key={milestone.id} className="flex gap-2 text-sm">
                        <span className="text-[#22D3EE]">•</span>
                        <span className="text-[#F8FAFC]/75">{milestone.title}</span>
                        <span className="ml-auto text-xs text-[#F8FAFC]/45">
                          {milestone.status.replace(/_/g, " ")}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-[#F8FAFC]/50">No milestones are available.</p>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
