"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Bookmark, Search } from "lucide-react";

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

interface AvailableWorkerProject {
  order_id: string;
  title: string;
  service_name: string;
  amount_cents: number;
  customer_requirements: string;
  payment_verified_at: string;
  deliveryPreference: "STANDARD" | "EXPRESS";
  priority: string;
}

interface AvailableWorker {
  id: string;
  full_name: string;
  employee_code: string;
}

function parseProjects(payload: unknown): {
  projects: WorkerProject[];
  availableProjects: AvailableWorkerProject[];
} {
  if (
    !payload ||
    typeof payload !== "object" ||
    !Array.isArray((payload as { projects?: unknown }).projects)
  ) {
    throw new Error("The project list response was invalid.");
  }
  const availableProjects = (payload as { availableProjects?: unknown })
    .availableProjects;
  if (availableProjects !== undefined && !Array.isArray(availableProjects)) {
    throw new Error("The available project list response was invalid.");
  }
  return {
    projects: (payload as { projects: WorkerProject[] }).projects,
    availableProjects:
      (availableProjects as AvailableWorkerProject[] | undefined) ?? [],
  };
}

export function WorkerProjectsClient({
  canClaim,
  canAssign,
}: {
  canClaim: boolean;
  canAssign: boolean;
}) {
  const [projects, setProjects] = useState<WorkerProject[]>([]);
  const [availableProjects, setAvailableProjects] = useState<
    AvailableWorkerProject[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadingError, setLoadingError] = useState<string | null>(null);
  const [workers, setWorkers] = useState<AvailableWorker[]>([]);
  const [selectedWorkers, setSelectedWorkers] = useState<Record<string, string>>({});
  const [workersLoading, setWorkersLoading] = useState(false);
  const [workersError, setWorkersError] = useState<string | null>(null);
  const [processingOrderId, setProcessingOrderId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [savedOrderIds, setSavedOrderIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const stored = JSON.parse(
        window.localStorage.getItem("nexora_worker_saved_work") ?? "[]"
      );
      if (Array.isArray(stored)) {
        setSavedOrderIds(
          new Set(stored.filter((value): value is string => typeof value === "string"))
        );
      }
    } catch {
      setSavedOrderIds(new Set());
    }
  }, []);

  const visibleAvailableProjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return availableProjects.filter((project) => {
      if (savedOnly && !savedOrderIds.has(project.order_id)) return false;
      if (!query) return true;
      return [
        project.title,
        project.service_name,
        project.customer_requirements,
        project.order_id,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [availableProjects, savedOnly, savedOrderIds, searchQuery]);

  function toggleSaved(orderId: string) {
    setSavedOrderIds((current) => {
      const next = new Set(current);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      window.localStorage.setItem(
        "nexora_worker_saved_work",
        JSON.stringify(Array.from(next))
      );
      return next;
    });
  }

  const loadProjects = useCallback(async () => {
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
            : "Unable to load projects.";
        throw new Error(message);
      }
      const result = parseProjects(payload);
      setProjects(result.projects);
      setAvailableProjects(result.availableProjects);
      setLoadingError(null);
    } catch (error) {
      setLoadingError(
        error instanceof Error ? error.message : "Unable to load projects."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!canAssign) return;
    let active = true;
    setWorkersLoading(true);
    fetch("/api/admin/projects/assign", { cache: "no-store" })
      .then(async (response) => {
        const payload = (await response.json()) as {
          workers?: AvailableWorker[];
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load active Workers.");
        }
        if (!Array.isArray(payload.workers)) {
          throw new Error("The active Worker list response was invalid.");
        }
        if (active) {
          setWorkers(payload.workers);
          setWorkersError(null);
        }
      })
      .catch((error) => {
        if (active) {
          setWorkersError(
            error instanceof Error ? error.message : "Could not load active Workers."
          );
        }
      })
      .finally(() => {
        if (active) setWorkersLoading(false);
      });
    return () => {
      active = false;
    };
  }, [canAssign]);

  async function processAvailableWork(
    orderId: string,
    endpoint: string,
    body: Record<string, string>,
    notice: string
  ) {
    setProcessingOrderId(orderId);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to process this work.");
      }
      setActionNotice(notice);
      await loadProjects();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to process this work."
      );
      await loadProjects();
    } finally {
      setProcessingOrderId(null);
    }
  }

  async function claimProject(orderId: string) {
    await processAvailableWork(
      orderId,
      "/api/portals/worker/projects/claim",
      { orderId },
      "Work claimed and assigned to you."
    );
  }

  async function assignProject(orderId: string) {
    const workerId = selectedWorkers[orderId];
    if (!workerId) return;
    await processAvailableWork(
      orderId,
      "/api/admin/projects/assign",
      { orderId, workerId },
      "Work assigned to the selected Worker."
    );
  }

  if (loading) {
    return (
      <section className="nexora-card rounded-2xl p-6 text-sm text-[#F8FAFC]/70" aria-live="polite">
        Loading your work…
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
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#F8FAFC]">
          {canClaim ? "Claim work" : "Available work"}
        </h2>
        <p className="mt-1 text-sm text-[#F8FAFC]/60">
          {canClaim
            ? "Claim verified development work to assign it to yourself."
            : canAssign
              ? "Assign verified development work to an active Worker."
              : "Available work is shown for oversight."}
        </p>
      </div>
      {(actionError || workersError) && (
        <p className="rounded-xl border border-rose-300/20 bg-rose-300/5 p-3 text-sm text-rose-200" role="alert">
          {actionError ?? workersError}
        </p>
      )}
      {actionNotice && (
        <p className="rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-3 text-sm text-emerald-100" role="status">
          {actionNotice}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative block min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
          <input
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search available work"
            className="w-full rounded-xl border border-white/10 bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-300/50"
          />
        </label>
        <button
          type="button"
          onClick={() => setSavedOnly((current) => !current)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${
            savedOnly
              ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-100"
              : "border-white/10 text-white/70"
          }`}
        >
          <Bookmark className="h-4 w-4" />
          Saved
        </button>
      </div>
      {visibleAvailableProjects.length ? (
        <div className="grid gap-4">
          {visibleAvailableProjects.map((project) => (
            <article key={project.order_id} className="nexora-card rounded-2xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                  {project.service_name} · {project.amount_cents === 0 ? "No payment required" : "Payment verified"}
                </p>
                {project.deliveryPreference === "EXPRESS" && (
                  <span className="rounded-full border border-amber-300/30 bg-amber-300/10 px-2.5 py-1 text-[11px] font-bold text-amber-100">
                    EXPRESS · URGENT PRIORITY
                  </span>
                )}
              </div>
              <h3 className="mt-1 font-bold text-[#F8FAFC]">{project.title}</h3>
              {project.customer_requirements && (
                <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-[#F8FAFC]/75">
                  {project.customer_requirements}
                </p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {canClaim && (
                  <button
                    type="button"
                    disabled={processingOrderId !== null}
                    onClick={() => void claimProject(project.order_id)}
                    className="rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"
                  >
                    {processingOrderId === project.order_id
                      ? "Claiming…"
                      : project.deliveryPreference === "EXPRESS"
                        ? "Claim express priority work"
                        : "Claim this work"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => toggleSaved(project.order_id)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold ${
                    savedOrderIds.has(project.order_id)
                      ? "border-cyan-300/40 bg-cyan-300/10 text-cyan-100"
                      : "border-white/15 text-white/75"
                  }`}
                >
                  <Bookmark className="h-4 w-4" />
                  {savedOrderIds.has(project.order_id) ? "Saved" : "Save"}
                </button>
              </div>
              {canAssign && (
                <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                  <label className="flex-1 text-xs text-[#F8FAFC]/65">
                    Assign to active Worker
                    <select
                      value={selectedWorkers[project.order_id] ?? ""}
                      onChange={(event) =>
                        setSelectedWorkers((current) => ({
                          ...current,
                          [project.order_id]: event.target.value,
                        }))
                      }
                      disabled={workersLoading || workers.length === 0 || processingOrderId !== null}
                      className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white disabled:opacity-50"
                    >
                      <option value="">
                        {workersLoading ? "Loading Workers…" : "Choose active Worker"}
                      </option>
                      {workers.map((worker) => (
                        <option key={worker.id} value={worker.id}>
                          {worker.full_name} · {worker.employee_code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    disabled={
                      processingOrderId !== null ||
                      !selectedWorkers[project.order_id] ||
                      workersLoading
                    }
                    onClick={() => void assignProject(project.order_id)}
                    className="self-end rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"
                  >
                    {processingOrderId === project.order_id ? "Assigning…" : "Assign to Worker"}
                  </button>
                  {!workersLoading && workers.length === 0 && (
                    <p className="self-center text-xs text-amber-200">
                      No active Workers are available for assignment.
                    </p>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="nexora-card rounded-2xl p-5 text-sm text-[#F8FAFC]/60">
          {availableProjects.length
            ? "No available work matches your search or Saved filter."
            : "No verified, unassigned development work is available right now."}
          {availableProjects.length === 0 && canClaim && " Claimable work will appear here after payment is verified."}
        </p>
      )}

      {!!projects.length && (
      <>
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
      </>
      )}
    </section>
  );
}
