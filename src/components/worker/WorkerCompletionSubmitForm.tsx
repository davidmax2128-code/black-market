"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Upload } from "lucide-react";

interface CompletionTask {
  id: string;
  title: string;
  status: string;
}

interface CompletionSubmitResponse {
  submission?: { id: string; status: string };
  error?: string;
}

const ACCEPTED_FILES =
  ".exe,.zip,.pdf,.html,.htm,.css,.js,.mjs,.py,.c,.h,.cpp,.hpp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.mp4,.webm";

export function WorkerCompletionSubmitForm({
  projectId,
  tasks,
  onSubmitted,
}: {
  projectId: string;
  tasks: CompletionTask[];
  onSubmitted: () => void;
}) {
  const [completionDate, setCompletionDate] = useState(
    () => new Date().toISOString().slice(0, 10)
  );
  const [description, setDescription] = useState("");
  const [tasksCompleted, setTasksCompleted] = useState("");
  const [finalNotes, setFinalNotes] = useState("");
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [inputKey, setInputKey] = useState(0);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const selectableTasks = tasks.filter((task) => task.status !== "COMPLETED");
  const changeForm = () => setIdempotencyKey(null);

  function toggleTask(taskId: string) {
    changeForm();
    setSelectedTaskIds((current) =>
      current.includes(taskId)
        ? current.filter((id) => id !== taskId)
        : [...current, taskId]
    );
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTaskIds.length) {
      setError("Select at least one assigned task completed for this submission.");
      return;
    }
    if (!files.length) {
      setError("Attach at least one deliverable or demonstration file.");
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    const requestKey = idempotencyKey ?? crypto.randomUUID();
    setIdempotencyKey(requestKey);
    const formData = new FormData();
    formData.set("projectId", projectId);
    formData.set("idempotencyKey", requestKey);
    formData.set("completionDate", completionDate);
    formData.set("completionDescription", description);
    formData.set("tasksCompleted", tasksCompleted);
    formData.set("completedTaskIds", JSON.stringify(selectedTaskIds));
    formData.set("finalNotes", finalNotes);
    for (const file of files) {
      formData.append("files", file);
    }

    try {
      const response = await fetch("/api/portals/worker/completions", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as CompletionSubmitResponse;
      if (!response.ok || !payload.submission) {
        throw new Error(payload.error ?? "Could not submit the completed work.");
      }

      setNotice("Completed work submitted. It will remain private until Admin review.");
      setIdempotencyKey(null);
      setDescription("");
      setTasksCompleted("");
      setFinalNotes("");
      setSelectedTaskIds([]);
      setFiles([]);
      setInputKey((current) => current + 1);
      onSubmitted();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not submit the completed work. Retry without changing the form to avoid duplicates."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="nexora-card space-y-4 rounded-2xl p-5"
      aria-labelledby="completion-submit-title"
    >
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
          WORKER COMPLETION
        </p>
        <h2 id="completion-submit-title" className="mt-1 text-lg font-bold text-white">
          Submit completed work
        </h2>
        <p className="mt-1 text-sm text-white/55">
          Your submission goes to Super Admin review. Customer access stays locked
          until approval.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-xs text-white/70">
          Completion date
          <input
            type="date"
            required
            max={new Date().toISOString().slice(0, 10)}
            value={completionDate}
            onChange={(event) => {
              changeForm();
              setCompletionDate(event.target.value);
            }}
            className="mt-2 block w-full rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-sm text-white"
          />
        </label>
        <div className="text-xs text-white/70">
          Project reference
          <p className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/85">
            Project {projectId}
          </p>
        </div>
      </div>

      <label className="block text-xs text-white/70">
        Description of completed work
        <textarea
          required
          minLength={10}
          maxLength={4000}
          rows={3}
          value={description}
          onChange={(event) => {
            changeForm();
            setDescription(event.target.value);
          }}
          placeholder="Describe the delivered scope and how it meets the project requirements."
          className="mt-2 block w-full rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white"
        />
      </label>

      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-white/75">
          Assigned tasks completed
        </legend>
        {selectableTasks.map((task) => (
          <label
            key={task.id}
            className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm text-white/80"
          >
            <input
              type="checkbox"
              checked={selectedTaskIds.includes(task.id)}
              onChange={() => toggleTask(task.id)}
              className="mt-0.5 accent-[#22D3EE]"
            />
            <span>
              {task.title}
              <span className="ml-2 text-xs text-white/45">
                {task.status.replace(/_/g, " ")}
              </span>
            </span>
          </label>
        ))}
        {!selectableTasks.length && (
          <p className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100/80">
            No open assigned tasks are available. Ask Admin to add or reopen a
            task before submitting completion.
          </p>
        )}
        {selectableTasks.length > 0 && (
          <p className="text-xs text-white/45">
            Only the selected tasks will enter review. Unselected tasks remain open.
          </p>
        )}
      </fieldset>

      <label className="block text-xs text-white/70">
        Tasks completed summary
        <textarea
          required
          minLength={3}
          maxLength={4000}
          rows={3}
          value={tasksCompleted}
          onChange={(event) => {
            changeForm();
            setTasksCompleted(event.target.value);
          }}
          placeholder="List the implementation, tests, and handoff tasks completed."
          className="mt-2 block w-full rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white"
        />
      </label>

      <label className="block text-xs text-white/70">
        Deliverables, screenshots, and demonstration evidence
        <input
          key={inputKey}
          type="file"
          required
          multiple
          accept={ACCEPTED_FILES}
          onChange={(event) => {
            changeForm();
            setFiles(Array.from(event.target.files ?? []));
          }}
          className="mt-2 block w-full text-sm text-white file:mr-3 file:rounded-lg file:border-0 file:bg-[#22D3EE] file:px-3 file:py-2 file:font-semibold file:text-[#070B14]"
        />
        <span className="mt-1 block text-xs text-white/45">
          Up to 10 private files, 100 MB combined. Supported: EXE, ZIP, source,
          PDF, Office, images, MP4, and WebM.
        </span>
      </label>
      {files.length > 0 && (
        <ul className="space-y-1 text-xs text-white/60" aria-label="Selected files">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`}>
              {file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB
            </li>
          ))}
        </ul>
      )}

      <label className="block text-xs text-white/70">
        Final project notes (internal to project team)
        <textarea
          maxLength={4000}
          rows={2}
          value={finalNotes}
          onChange={(event) => {
            changeForm();
            setFinalNotes(event.target.value);
          }}
          className="mt-2 block w-full rounded-lg border border-white/10 bg-black/20 p-3 text-sm text-white"
        />
      </label>

      <p className="text-xs text-amber-200/80">
        File scanning is not configured. Files remain private and require manual
        Admin review before customer download.
      </p>
      {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
      {notice && <p className="text-sm text-emerald-300" role="status">{notice}</p>}
      <button
        type="submit"
        disabled={busy || !selectableTasks.length}
        className="inline-flex items-center gap-2 rounded-lg bg-[#1677FF] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
        {busy ? "Submitting…" : "Submit completed work"}
      </button>
      {notice && (
        <p className="inline-flex items-center gap-2 text-xs text-emerald-200">
          <CheckCircle2 className="h-4 w-4" />
          Submission is available to Super Admin and Finance.
        </p>
      )}
    </form>
  );
}
