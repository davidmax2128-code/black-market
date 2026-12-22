"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Search, Trash2, UserRound, UserRoundX, Users } from "lucide-react";
import { downloadAndScheduleDirectoryCsv } from "@/lib/csv";

type EmploymentStatus = "ACTIVE" | "ON_LEAVE" | "SUSPENDED" | "TERMINATED";

interface WorkerRecord {
  id: string;
  email: string;
  full_name: string;
  account_status: string;
  avatar_url: string | null;
  created_at: string;
  employee: {
    employee_code: string;
    department: string;
    job_title: string;
    employment_status: EmploymentStatus;
    hired_at: string;
  } | null;
  phone: {
    number: string | null;
  };
  contactHistory: Array<{
    id: string;
    field_name: string;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
  }>;
  work: {
    projectCount: number;
    activeProjectCount: number;
    completedProjectCount: number;
    taskCount: number;
    completedTaskCount: number;
    completionSubmissionCount: number;
    approvedCompletionCount: number;
  };
}

const employmentStatuses: EmploymentStatus[] = ["ACTIVE", "ON_LEAVE", "SUSPENDED", "TERMINATED"];

export function WorkerDirectoryClient() {
  const [workers, setWorkers] = useState<WorkerRecord[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const response = await fetch("/api/admin/workers");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not load worker directory.");
    setWorkers(payload.workers ?? []);
  }

  useEffect(() => {
    let active = true;
    fetch("/api/admin/workers")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load worker directory.");
        if (active) setWorkers(payload.workers ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load worker directory.");
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return workers;
    return workers.filter((worker) =>
      [
        worker.full_name,
        worker.email,
        worker.employee?.employee_code,
        worker.employee?.department,
        worker.employee?.job_title,
        worker.phone.number,
      ]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(query))
    );
  }, [search, workers]);

  async function exportWorkers() {
    if (!workers.length) return;
    if (!window.confirm(
      "Download all worker records? This permanently deletes each exported worker's account and all linked order, finance, project, work, and audit records within 48 hours. This cannot be undone."
    )) {
      return;
    }

    const rows = [
      ["Worker ID", "Name", "Email", "Avatar URL", "Phone", "Employee code", "Department", "Job title", "Employment status", "Account status", "Joined", "Projects", "Active projects", "Completed projects", "Tasks", "Completed tasks", "Completion submissions", "Approved completions", "Contact history (JSON)", "Work summary (JSON)"],
      ...workers.map((worker) => [
        worker.id,
        worker.full_name,
        worker.email,
        worker.avatar_url,
        worker.phone.number,
        worker.employee?.employee_code,
        worker.employee?.department,
        worker.employee?.job_title,
        worker.employee?.employment_status,
        worker.account_status,
        worker.employee?.hired_at ?? worker.created_at,
        worker.work.projectCount,
        worker.work.activeProjectCount,
        worker.work.completedProjectCount,
        worker.work.taskCount,
        worker.work.completedTaskCount,
        worker.work.completionSubmissionCount,
        worker.work.approvedCompletionCount,
        JSON.stringify(worker.contactHistory),
        JSON.stringify(worker.work),
      ]),
    ];
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      await downloadAndScheduleDirectoryCsv(
        "WORKER",
        workers.map((worker) => worker.id),
        `worker-directory-${new Date().toISOString().slice(0, 10)}.csv`,
        rows
      );
      setNotice("Worker CSV downloaded. All exported worker data is scheduled for permanent deletion within 48 hours.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export worker records.");
    } finally {
      setExporting(false);
    }
  }

  async function removeWorker(worker: WorkerRecord) {
    const name = worker.full_name || worker.email;
    if (!window.confirm(
      `Delete ${name} from the active worker directory and revoke portal access? Existing finance and work history will be retained.`
    )) {
      return;
    }

    setBusy(worker.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/workers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: worker.id }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not remove worker.");
      }
      setWorkers((current) => current.filter((item) => item.id !== worker.id));
      setNotice(`${name} was deleted from the active directory. Historical records were retained.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove worker.");
    } finally {
      setBusy(null);
    }
  }

  async function removeAllWorkers() {
    if (!workers.length) return;
    if (!window.confirm(
      `Delete all ${workers.length} workers from the active directory? This revokes their portal access and retains historical finance and work records. This cannot be undone.`
    )) {
      return;
    }

    setBusy("__all__");
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/workers", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserIds: workers.map((worker) => worker.id) }),
      });
      const payload = await response.json();
      if (!response.ok) {
        if (payload.code === "MFA_STEPUP_REQUIRED") {
          window.location.assign(`/auth/mfa/verify?next=${encodeURIComponent(window.location.pathname)}`);
          return;
        }
        throw new Error(payload.error ?? "Could not remove all workers.");
      }
      setWorkers([]);
      setNotice(`${payload.removedCount ?? workers.length} workers were deleted from the active directory. Historical records were retained.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove all workers.");
    } finally {
      setBusy(null);
    }
  }

  async function saveWorker(workerId: string, form: HTMLFormElement) {
    const formData = new FormData(form);
    setBusy(workerId);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/workers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId: workerId,
          department: String(formData.get("department") ?? ""),
          jobTitle: String(formData.get("jobTitle") ?? ""),
          employmentStatus: String(formData.get("employmentStatus") ?? "ACTIVE"),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update worker.");
      await load();
      setNotice("Worker profile updated and audited.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update worker.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="grid gap-3 sm:grid-cols-3">
        <article className="nexora-card rounded-2xl p-5"><p className="text-xs text-white/50">Workers</p><p className="mt-1 text-2xl font-bold text-white">{workers.length}</p></article>
        <article className="nexora-card rounded-2xl p-5"><p className="text-xs text-white/50">Active</p><p className="mt-1 text-2xl font-bold text-emerald-200">{workers.filter((worker) => worker.employee?.employment_status === "ACTIVE").length}</p></article>
        <article className="nexora-card rounded-2xl p-5"><p className="text-xs text-white/50">Saved phone contacts</p><p className="mt-1 text-2xl font-bold text-cyan-200">{workers.filter((worker) => worker.phone.number).length}</p></article>
      </section>

      <section className="nexora-card rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">SUPER ADMIN · PEOPLE</p>
            <h2 className="mt-1 text-xl font-bold text-white">Worker directory</h2>
            <p className="mt-1 text-sm text-white/50">Manage permitted employee details and review work activity.</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block w-full sm:max-w-sm">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/35" />
            <input className="w-full rounded-xl border border-white/10 bg-[#070B14] py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-300/50" placeholder="Search workers" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
            <button type="button" disabled={busy === "__all__" || !workers.length} onClick={() => void removeAllWorkers()} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-rose-300/25 px-3 py-2.5 text-sm text-rose-100 hover:bg-rose-300/10 disabled:opacity-50">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {busy === "__all__" ? "Deleting…" : "Delete all"}
            </button>
            <button type="button" disabled={exporting || !workers.length} onClick={() => void exportWorkers()} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/10 px-3 py-2.5 text-sm text-white/75 hover:bg-white/5 disabled:opacity-50">
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? "Preparing export…" : "Download CSV"}
            </button>
          </div>
        </div>

        {error && <p className="mt-4 rounded-lg border border-rose-300/20 bg-rose-300/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
        {notice && <p className="mt-4 rounded-lg border border-emerald-300/20 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}

        <div className="mt-5 space-y-4">
          {filtered.map((worker) => (
            <article key={worker.id} className="rounded-2xl border border-white/10 bg-[#070B14]/70 p-4 sm:p-5">
              <div className="flex flex-col gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-300/10 text-cyan-200"><UserRound className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-white">{worker.full_name || "Unnamed worker"}</h3>
                      <p className="break-all text-sm text-white/55">{worker.email}</p>
                      <p className="mt-1 text-xs text-white/40">{worker.employee?.employee_code ?? "No employee code"} · {worker.employee?.job_title || "Role not set"}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid min-w-0 gap-3 sm:grid-cols-2">
                    <div className="min-w-0 rounded-xl border border-white/5 bg-white/[0.025] p-3">
                      <p className="text-[11px] uppercase tracking-wide text-white/40">Contact status</p>
                      <p className="mt-1 break-all text-sm text-white/75">
                        {worker.phone.number
                          ? `${worker.phone.number} · Saved`
                          : "No phone number saved"}
                      </p>
                    </div>
                    <div className="min-w-0 rounded-xl border border-white/5 bg-white/[0.025] p-3">
                      <p className="text-[11px] uppercase tracking-wide text-white/40">Work record</p>
                      <p className="mt-1 break-words text-sm text-white/75">{worker.work.activeProjectCount} active · {worker.work.completedProjectCount} completed projects · {worker.work.completedTaskCount}/{worker.work.taskCount} tasks</p>
                      <p className="mt-1 text-xs text-white/40">{worker.work.approvedCompletionCount} approved completion records</p>
                    </div>
                  </div>
                  {worker.contactHistory.filter((item) => item.field_name === "phone_number").length > 0 && (
                    <details className="mt-3 rounded-xl border border-white/5 bg-white/[0.025] p-3">
                      <summary className="cursor-pointer text-xs font-medium text-white/55">Contact change history</summary>
                      <ul className="mt-2 space-y-2">
                        {worker.contactHistory
                          .filter((item) => item.field_name === "phone_number")
                          .slice(0, 5)
                          .map((item) => (
                            <li key={item.id} className="break-all text-xs text-white/50">
                              {item.old_value ? `${item.old_value} → ` : ""}{item.new_value} · {new Date(item.created_at).toLocaleString()}
                            </li>
                          ))}
                      </ul>
                    </details>
                  )}
                </div>

                <form
                  className="grid w-full gap-2 sm:grid-cols-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveWorker(worker.id, event.currentTarget);
                  }}
                >
                  <label className="space-y-1 text-xs text-white/45">
                    Department
                    <input name="department" defaultValue={worker.employee?.department ?? ""} maxLength={80} required className="w-full rounded-lg border border-white/10 bg-[#0B1220] px-2.5 py-2 text-sm text-white outline-none focus:border-cyan-300/50" />
                  </label>
                  <label className="space-y-1 text-xs text-white/45">
                    Job title
                    <input name="jobTitle" defaultValue={worker.employee?.job_title ?? ""} maxLength={80} required className="w-full rounded-lg border border-white/10 bg-[#0B1220] px-2.5 py-2 text-sm text-white outline-none focus:border-cyan-300/50" />
                  </label>
                  <label className="space-y-1 text-xs text-white/45">
                    Employment
                    <select name="employmentStatus" defaultValue={worker.employee?.employment_status ?? "ACTIVE"} className="w-full rounded-lg border border-white/10 bg-[#0B1220] px-2.5 py-2 text-sm text-white outline-none focus:border-cyan-300/50">
                      {employmentStatuses.map((status) => <option key={status} value={status}>{status.replace(/_/g, " ")}</option>)}
                    </select>
                  </label>
                  <div className="flex items-center justify-between gap-2 text-xs text-white/40 sm:col-span-3">
                    <span>Account: {worker.account_status.replace(/_/g, " ")} · Joined {new Date(worker.employee?.hired_at ?? worker.created_at).toLocaleDateString()}</span>
                    <span className="flex flex-wrap justify-end gap-2">
                      <button disabled={busy === worker.id} className="rounded-lg border border-cyan-300/25 bg-cyan-300/10 px-3 py-2 font-semibold text-cyan-100 disabled:opacity-50">
                        {busy === worker.id ? "Saving…" : "Save employee details"}
                      </button>
                      <button
                        type="button"
                        disabled={busy === worker.id}
                        onClick={() => void removeWorker(worker)}
                        className="inline-flex items-center gap-2 rounded-lg border border-rose-300/20 px-3 py-2 font-semibold text-rose-200 disabled:opacity-50"
                      >
                        <UserRoundX className="h-4 w-4" aria-hidden="true" />
                        Delete worker
                      </button>
                    </span>
                  </div>
                </form>
              </div>
            </article>
          ))}
          {!filtered.length && (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-white/45">
              <Users className="mx-auto mb-2 h-5 w-5" />
              No workers match this search.
            </div>
          )}
        </div>
      </section>
      <p className="text-xs text-white/40">Role changes, account suspension, and security actions remain in Security Command. Employee detail edits require recent MFA.</p>
    </div>
  );
}
