"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MessageCircle, Send, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { useProjectMessageRealtime } from "@/lib/realtime/useProjectMessageRealtime";

interface WorkerProject {
  id: string;
  title: string;
  status: string;
  customer_visible_status: string;
  customer_visible_progress: number;
  customer_name: string;
}

interface WorkerMessage {
  id: string;
  project_id: string;
  sender_id: string;
  message_type: "CUSTOMER" | "ADMIN_WORKER";
  body: string;
  created_at: string;
  sender: { id: string; full_name: string } | null;
}

export function WorkerMessagesClient({
  currentUserId,
  initialProjectId = "",
}: {
  currentUserId: string;
  initialProjectId?: string;
}) {
  const [messages, setMessages] = useState<WorkerMessage[]>([]);
  const [projects, setProjects] = useState<WorkerProject[]>([]);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [messageType, setMessageType] = useState<"CUSTOMER" | "ADMIN_WORKER">("CUSTOMER");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const activeProjectId = useRef(projectId);
  const requestSequence = useRef(0);
  activeProjectId.current = projectId;

  const loadMessages = useCallback(async () => {
    if (!projectId) return;
    const requestId = ++requestSequence.current;
    const response = await fetch(`/api/portals/worker/messages?projectId=${projectId}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not load messages.");
    if (requestId === requestSequence.current && activeProjectId.current === projectId) {
      setMessages(payload.messages ?? []);
      setHasMore(payload.hasMore === true);
    }
  }, [projectId]);

  const refreshMessages = useCallback(() => {
    setRefresh((current) => current + 1);
  }, []);
  const realtimeStatus = useProjectMessageRealtime(projectId, refreshMessages);

  useEffect(() => {
    let active = true;
    async function loadProjects() {
      try {
        const response = await fetch("/api/portals/worker/messages");
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load assigned projects.");
        if (!active) return;
        const assignedProjects = (payload.projects ?? []) as WorkerProject[];
        setProjects(assignedProjects);
        setProjectId((current) => {
          if (assignedProjects.some((project) => project.id === current)) return current;
          if (assignedProjects.some((project) => project.id === initialProjectId)) return initialProjectId;
          return assignedProjects[0]?.id ?? "";
        });
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load assigned projects.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProjects();
    return () => {
      active = false;
    };
  }, [initialProjectId]);

  useEffect(() => {
    let active = true;
    setError(null);
    loadMessages()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load messages.");
      });
    return () => {
      active = false;
    };
  }, [loadMessages, refresh]);

  const activeProject = useMemo(
    () => projects.find((project) => project.id === projectId) ?? null,
    [projects, projectId]
  );

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!projectId || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/portals/worker/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          messageType,
          body,
          clientMessageId: crypto.randomUUID(),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Message was not sent.");
      setBody("");
      await loadMessages();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Message was not sent.");
    } finally {
      setBusy(false);
    }
  }

  async function loadOlder() {
    const cursor = messages[0]?.created_at;
    if (!projectId || !cursor || !hasMore) return;
    setLoadingOlder(true);
    setError(null);
    try {
      const requestedProjectId = projectId;
      const response = await fetch(
        `/api/portals/worker/messages?projectId=${requestedProjectId}&before=${encodeURIComponent(cursor)}`
      );
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not load older messages.");
      if (activeProjectId.current === requestedProjectId) {
        setMessages((current) => [...(payload.messages ?? []), ...current]);
        setHasMore(payload.hasMore === true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load older messages.");
    } finally {
      setLoadingOlder(false);
    }
  }

  if (loading) {
    return <section className="nexora-card rounded-2xl p-6 text-sm text-white/60">Loading your secure conversations…</section>;
  }
  if (error && !projects.length) {
    return <section className="nexora-card rounded-2xl p-6 text-sm text-rose-200" role="alert">{error}</section>;
  }
  if (!projects.length) {
    return (
      <section className="nexora-card rounded-2xl p-8 text-center">
        <MessageCircle className="mx-auto h-8 w-8 text-cyan-300" />
        <h2 className="mt-3 font-semibold text-white">No project conversations yet</h2>
        <p className="mt-1 text-sm text-white/55">A conversation becomes available after a project is assigned to you.</p>
      </section>
    );
  }

  return (
    <div className="grid min-h-[34rem] overflow-hidden rounded-2xl border border-white/10 bg-[#0B1120] lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="border-b border-white/10 p-4 lg:border-b-0 lg:border-r">
        <div className="mb-4">
          <h2 className="font-bold text-white">Project inbox</h2>
          <p className="mt-1 text-xs text-white/45">Only projects assigned to you</p>
        </div>
        <nav aria-label="Assigned project conversations" className="space-y-2">
          {projects.map((project) => (
            <button
              type="button"
              key={project.id}
              onClick={() => {
                setMessages([]);
                setProjectId(project.id);
              }}
              disabled={busy}
              className={`w-full rounded-xl border p-3 text-left transition ${
                project.id === projectId
                  ? "border-cyan-300/35 bg-cyan-300/10"
                  : "border-white/5 bg-white/[0.025] hover:bg-white/[0.06]"
              }`}
            >
              <span className="block truncate text-sm font-semibold text-white">{project.title}</span>
              <span className="mt-1 block truncate text-xs text-white/50">{project.customer_name}</span>
              <span className="mt-2 block text-[11px] text-cyan-200/75">
                {project.customer_visible_status.replace(/_/g, " ")} · {project.customer_visible_progress}%
              </span>
            </button>
          ))}
        </nav>
      </aside>

      <section className="flex min-h-[34rem] min-w-0 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <p className="truncate font-semibold text-white">{activeProject?.title}</p>
            <p className="mt-1 text-xs text-white/50">{activeProject?.customer_name} · Project communication</p>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1.5 text-xs ${realtimeStatus === "connected" ? "text-emerald-300" : "text-amber-200"}`}>
            {realtimeStatus === "connected" ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {realtimeStatus === "connected" ? "Live" : realtimeStatus === "connecting" ? "Connecting…" : "Live unavailable"}
          </span>
        </header>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5" aria-live="polite">
          {error && <p className="rounded-lg bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
          {hasMore && (
            <button type="button" disabled={loadingOlder} onClick={() => void loadOlder()} className="mx-auto block rounded-lg border border-white/10 px-3 py-1.5 text-xs text-white/65 disabled:opacity-50">
              {loadingOlder ? "Loading…" : "Load older messages"}
            </button>
          )}
          {messages.map((message) => (
            <article key={message.id} className={`${message.sender_id === currentUserId ? "ml-auto" : "mr-auto"} max-w-[90%] rounded-2xl border p-3 sm:max-w-[75%] ${message.message_type === "ADMIN_WORKER" ? "border-violet-300/20 bg-violet-300/[0.07]" : "border-white/10 bg-white/[0.045]"}`}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="font-semibold text-white">{message.sender_id === currentUserId ? "You" : message.sender?.full_name ?? "Project participant"}</span>
                {message.message_type === "ADMIN_WORKER" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-300/10 px-2 py-0.5 text-violet-200">
                    <ShieldCheck className="h-3 w-3" /> Team only
                  </span>
                )}
                <time className="text-white/40">{new Date(message.created_at).toLocaleString()}</time>
              </div>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/80">{message.body}</p>
            </article>
          ))}
          {!messages.length && (
            <div className="grid h-full min-h-48 place-content-center text-center">
              <MessageCircle className="mx-auto h-7 w-7 text-white/25" />
              <p className="mt-2 text-sm text-white/50">Start a conversation about this project.</p>
            </div>
          )}
        </div>

        <form onSubmit={send} className="border-t border-white/10 p-4 sm:p-5">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="worker-message-visibility" className="text-xs font-medium text-white/60">Message visibility</label>
            <select
              id="worker-message-visibility"
              value={messageType}
              onChange={(event) => setMessageType(event.target.value as "CUSTOMER" | "ADMIN_WORKER")}
              className="rounded-lg border border-white/10 bg-[#070B14] px-3 py-2 text-xs text-white"
            >
              <option value="CUSTOMER">Customer-visible</option>
              <option value="ADMIN_WORKER">Private to Black Market team</option>
            </select>
          </div>
          <div className="flex items-end gap-2">
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              maxLength={4000}
              rows={3}
              aria-label="Write a project message"
              className="min-w-0 flex-1 resize-y rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-cyan-300/40"
              placeholder={messageType === "CUSTOMER" ? "Share a progress update or ask the customer a question…" : "Write a note for the assigned project team…"}
            />
            <button
              type="submit"
              disabled={busy || !body.trim()}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-bold text-slate-950 disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-white/40">
            {messageType === "CUSTOMER"
              ? "Visible to this customer and authorized project administrators."
              : "Visible only to the assigned worker and authorized administrators."}
          </p>
          {activeProject && (
            <Link href={`/worker/projects/${activeProject.id}`} className="mt-3 inline-flex text-xs text-cyan-200 hover:underline">
              View project tasks and progress
            </Link>
          )}
        </form>
      </section>
    </div>
  );
}
