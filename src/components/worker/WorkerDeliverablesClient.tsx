"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Trash2, Upload } from "lucide-react";
import { Skeleton } from "@/components/ui";
import { archiveFolderAsZip } from "@/lib/projects/folder-archive";

interface ProjectOption {
  id: string;
  title: string;
  tasks: Array<{ id: string; title: string }>;
}

interface Deliverable {
  id: string;
  project_id: string;
  file_name: string;
  summary: string;
  review_status: string;
  version_number: number;
  submitted_at: string;
}

export function WorkerDeliverablesClient() {
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [deliverables, setDeliverables] = useState<Deliverable[]>([]);
  const [projectId, setProjectId] = useState("");
  const [taskId, setTaskId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [archivingFolder, setArchivingFolder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteBusyId, setDeleteBusyId] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/portals/worker/deliverables", { signal });
    const payload: {
      error?: string;
      projects?: ProjectOption[];
      deliverables?: Deliverable[];
    } = await response.json();
    if (!response.ok) {
      throw new Error(payload.error ?? "Could not load files.");
    }
    setProjects(payload.projects ?? []);
    setDeliverables(payload.deliverables ?? []);
    setProjectId((current) => current || payload.projects?.[0]?.id || "");
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal)
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : "Could not load files.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);

  async function retryLoad() {
    setLoading(true);
    setError(null);
    try {
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load files.");
    } finally {
      setLoading(false);
    }
  }

  async function deleteDeliverable(deliverable: Deliverable) {
    if (!window.confirm(`Delete ${deliverable.file_name}? This cannot be undone.`)) return;

    setDeleteBusyId(deliverable.id);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/portals/worker/deliverables/${encodeURIComponent(deliverable.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not delete the file.");
      setDeliverables((current) => current.filter((item) => item.id !== deliverable.id));
      setNotice(`${deliverable.file_name} was deleted.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete the file.");
    } finally {
      setDeleteBusyId(null);
    }
  }

  async function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!projectId || !file) {
      setError("Choose a project and a file to upload.");
      return;
    }
    setBusy(true);
    setUploadProgress(0);
    setError(null);
    setNotice(null);
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("taskId", taskId);
    formData.set("summary", summary);
    formData.set("file", file);
    try {
      const payload = await new Promise<unknown>((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", "/api/portals/worker/deliverables");
        request.withCredentials = true;
        request.timeout = 180000;
        request.upload.addEventListener("progress", (event) => {
          if (event.lengthComputable) {
            setUploadProgress(Math.round((event.loaded / event.total) * 100));
          }
        });
        request.addEventListener("load", () => {
          let responseBody: unknown;
          try {
            responseBody = JSON.parse(request.responseText);
          } catch {
            reject(new Error("The upload server returned an invalid response."));
            return;
          }
          if (request.status < 200 || request.status >= 300) {
            const message =
              responseBody &&
              typeof responseBody === "object" &&
              "error" in responseBody &&
              typeof responseBody.error === "string"
                ? responseBody.error
                : "Upload failed.";
            reject(new Error(message));
            return;
          }
          resolve(responseBody);
        });
        request.addEventListener("error", () => reject(new Error("Network error while uploading.")));
        request.addEventListener("timeout", () => reject(new Error("Upload timed out. Try again.")));
        request.addEventListener("abort", () => reject(new Error("Upload was cancelled.")));
        request.send(formData);
      });
      if (!payload || typeof payload !== "object" || !("deliverable" in payload)) {
        throw new Error("The upload response was incomplete.");
      }
      setNotice("File submitted for Admin review. Customer access stays disabled until approval.");
      setUploadProgress(100);
      setFile(null);
      setFileInputKey((current) => current + 1);
      setSummary("");
      setTaskId("");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  const selectedProject = projects.find((project) => project.id === projectId);
  return (
    <div className="space-y-6" aria-busy={loading}>
      {loading && (
        <div
          className="grid gap-3 sm:grid-cols-2"
          role="status"
          aria-label="Loading assigned projects and submitted files"
        >
          <span className="sr-only">
            Loading assigned projects and submitted files…
          </span>
          <Skeleton className="h-28 rounded-xl border border-white/10" />
          <Skeleton className="h-28 rounded-xl border border-white/10" />
        </div>
      )}
      {!loading && !error && !projects.length && (
        <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-white/65">
          No projects are assigned to your account yet. Assigned work will appear here.
        </p>
      )}
      <form className="nexora-card space-y-4 rounded-2xl p-5" onSubmit={upload}>
        <h2 className="font-bold text-white">Submit a deliverable</h2>
        <p className="text-sm text-white/55">Upload project files for review. Customer access stays locked until an Admin approves them.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-xs text-white/70">
            Project
            <select
              value={projectId}
              onChange={(event) => { setProjectId(event.target.value); setTaskId(""); }}
              required
              className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
            >
              <option value="">Select project</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}
            </select>
          </label>
          <label className="text-xs text-white/70">
            Related task (optional)
            <select
              value={taskId}
              onChange={(event) => setTaskId(event.target.value)}
              className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
            >
              <option value="">Project-level file</option>
              {(selectedProject?.tasks ?? []).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
            </select>
          </label>
        </div>
        <label className="block text-xs text-white/70">
          File (source code, EXE, ZIP, PDF, Office, image, or supported video; up to 100 MB)
          <input
            key={fileInputKey}
            type="file"
            disabled={busy || archivingFolder}
            accept=".html,.htm,.css,.js,.mjs,.py,.c,.h,.cpp,.hpp,.zip,.exe,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp4,.webm"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              setError(null);
              setNotice(null);
            }}
            className="mt-2 block w-full text-sm text-white file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-300 file:px-3 file:py-2 file:font-semibold file:text-slate-950"
          />
        </label>
        <div>
          <input
            ref={(element) => {
              folderInputRef.current = element;
              element?.setAttribute("webkitdirectory", "");
            }}
            type="file"
            multiple
            aria-label="Choose a folder to upload as a ZIP file"
            className="sr-only"
            onChange={async (event) => {
              const input = event.currentTarget;
              const files = Array.from(input.files ?? []);
              if (!files.length) return;
              setArchivingFolder(true);
              setFile(null);
              setError(null);
              setNotice(null);
              try {
                const archive = await archiveFolderAsZip(files);
                setFile(archive);
                setNotice(
                  `Folder ready as ${archive.name}; its directory structure is preserved.`
                );
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "Could not package the selected folder."
                );
              } finally {
                setArchivingFolder(false);
                input.value = "";
              }
            }}
          />
          <button
            type="button"
            disabled={busy || archivingFolder}
            onClick={() => folderInputRef.current?.click()}
            className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white hover:bg-white/5 disabled:opacity-50"
          >
            {archivingFolder ? "Packaging folder…" : "Choose folder (ZIP)"}
          </button>
          <p className="mt-2 text-xs text-white/45">
            Folder contents are packaged into one ZIP, preserving subfolders. The folder and ZIP must each be 100 MB or smaller.
          </p>
        </div>
        {file && (
          <p className="text-xs text-white/60" role="status">
            Ready to upload: {file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB
          </p>
        )}
        <label className="block text-xs text-white/70">
          Summary
          <textarea
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            maxLength={2000}
            rows={2}
            className="mt-2 block w-full rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white"
          />
        </label>
        <p className="text-xs text-amber-200/80">
          Files are stored privately. Malware scanning is not configured; files require manual Admin review.
        </p>
        {busy && uploadProgress !== null && (
          <div aria-live="polite">
            <div className="mb-1 flex justify-between text-xs text-white/60">
              <span>Upload progress</span>
              <span>{uploadProgress}%</span>
            </div>
            <progress
              aria-label="File upload progress"
              max={100}
              value={uploadProgress}
              className="h-2 w-full accent-cyan-300"
            />
          </div>
        )}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-3" role="alert">
            <p className="text-sm text-rose-300">{error}</p>
            {!loading && !projects.length && (
              <button type="button" onClick={retryLoad} className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white hover:bg-white/5">
                Retry
              </button>
            )}
          </div>
        )}
        {notice && <p className="text-sm text-emerald-300" role="status">{notice}</p>}
        <button
          type="submit"
          disabled={busy || archivingFolder || loading || !projects.length}
          className="inline-flex items-center gap-2 rounded-lg bg-cyan-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-50"
        >
          <Upload className="h-4 w-4" /> {busy ? "Uploading…" : "Upload for review"}
        </button>
      </form>

      <section className="space-y-3">
        <div>
          <h2 className="font-bold text-white">Your submitted files</h2>
          <p className="mt-1 text-sm text-white/50">{deliverables.length} file{deliverables.length === 1 ? "" : "s"} submitted</p>
        </div>
        {loading && <div className="h-20 animate-pulse rounded-xl bg-white/[0.04]" aria-hidden="true" />}
        {deliverables.map((item) => (
          <article key={item.id} className="nexora-card flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
            <div>
              <p className="font-semibold text-white">{item.file_name}</p>
              <p className="mt-1 text-xs text-white/55">
                {projects.find((project) => project.id === item.project_id)?.title ?? "Assigned project"} · Version {item.version_number} · {new Date(item.submitted_at).toLocaleString()}
              </p>
              <span className="mt-2 inline-flex rounded-full border border-cyan-200/20 bg-cyan-200/10 px-2.5 py-1 text-xs font-medium capitalize text-cyan-100">
                {item.review_status.replace(/_/g, " ")}
              </span>
              {item.summary && <p className="mt-1 text-sm text-white/65">{item.summary}</p>}
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/api/portals/worker/deliverables/${item.id}`}
                className="rounded-lg border border-white/10 p-2 text-cyan-200"
                aria-label={`Download ${item.file_name}`}
              >
                <Download className="h-4 w-4" />
              </a>
              <button
                type="button"
                disabled={deleteBusyId === item.id}
                onClick={() => void deleteDeliverable(item)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300/25 p-2 text-rose-100 disabled:opacity-50"
                aria-label={`Delete ${item.file_name}`}
              >
                <Trash2 className="h-4 w-4" />
                <span className="sr-only">{deleteBusyId === item.id ? "Deleting…" : "Delete"}</span>
              </button>
            </div>
          </article>
        ))}
        {!loading && !deliverables.length && !error && (
          <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-white/55">
            No deliverables submitted yet. Your approved uploads will be listed here.
          </p>
        )}
      </section>
    </div>
  );
}
