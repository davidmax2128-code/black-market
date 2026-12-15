"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, MessageCircle, Send, Wifi, WifiOff } from "lucide-react";
import { useProjectMessageRealtime } from "@/lib/realtime/useProjectMessageRealtime";
import { Skeleton } from "@/components/ui";

interface CustomerProject {
  id: string;
  title: string;
  service_name: string;
  status: string;
  customer_visible_status: string;
  customer_visible_progress: number;
  deadline: string | null;
  worker_name: string;
}

interface CustomerMessage {
  id: string;
  project_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender: { id: string; full_name: string } | null;
}

export function CustomerMessagesClient({
  currentUserId,
  initialProjectId = "",
}: {
  currentUserId: string;
  initialProjectId?: string;
}) {
  const [projects, setProjects] = useState<CustomerProject[]>([]);
  const [messages, setMessages] = useState<CustomerMessage[]>([]);
  const [projectId, setProjectId] = useState(initialProjectId);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const activeProjectId = useRef(projectId);
  const requestSequence = useRef(0);
  activeProjectId.current = projectId;

  const loadMessages = useCallback(async () => {
    if (!projectId) return;
    const requestId = ++requestSequence.current;
    const response = await fetch(`/api/portals/customer/messages?projectId=${projectId}`);
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not load this conversation.");
    if (requestId === requestSequence.current && activeProjectId.current === projectId) {
      setMessages(payload.messages ?? []);
      setHasMore(payload.hasMore === true);
    }
  }, [projectId]);
  const refreshMessages = useCallback(() => setRefresh((value) => value + 1), []);
  const realtimeStatus = useProjectMessageRealtime(projectId, refreshMessages);

  useEffect(() => {
    let active = true;
    async function loadProjects() {
      try {
        const response = await fetch("/api/portals/customer/messages");
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load your project conversations.");
        if (!active) return;
        const conversations = (payload.projects ?? []) as CustomerProject[];
        setProjects(conversations);
        setProjectId((current) => {
          if (conversations.some((project) => project.id === current)) return current;
          if (conversations.some((project) => project.id === initialProjectId)) return initialProjectId;
          return conversations[0]?.id ?? "";
        });
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load your project conversations.");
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
    loadMessages().catch((cause) => {
      if (active) setError(cause instanceof Error ? cause.message : "Could not load this conversation.");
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
    if (!projectId || !draft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/portals/customer/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          body: draft,
          clientMessageId: crypto.randomUUID(),
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Your message could not be sent.");
      setDraft("");
      await loadMessages();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your message could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function loadOlder() {
    const cursor = messages[0]?.created_at;
    if (!projectId || !cursor || !hasMore) return;
    setLoadingOlder(true);
    setError(null);
    const requestedProjectId = projectId;
    try {
      const response = await fetch(
        `/api/portals/customer/messages?projectId=${requestedProjectId}&before=${encodeURIComponent(cursor)}`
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
    return (
      <section
        className="customer-panel space-y-4 p-6"
        role="status"
        aria-label="Loading secure project conversations"
      >
        <span className="sr-only">Loading secure project conversations…</span>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-20 w-3/4 rounded-xl" />
        <Skeleton className="ml-auto h-16 w-2/3 rounded-xl" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </section>
    );
  }
  if (error && !projects.length) {
    return <p className="customer-form-error" role="alert">{error}</p>;
  }
  if (!projects.length) {
    return (
      <section className="customer-empty-state">
        <MessageCircle />
        <h3>No project conversations yet</h3>
        <p>Messages become available after a worker is assigned to your confirmed project.</p>
        <Link href="/customer/projects" className="mt-2 inline-flex items-center gap-2 text-sm text-cyan-200 hover:underline">
          View my projects <ArrowUpRight className="h-4 w-4" />
        </Link>
      </section>
    );
  }

  return (
    <div className="grid min-h-[34rem] overflow-hidden rounded-2xl border border-white/10 bg-[#0B1120] lg:grid-cols-[18rem_minmax(0,1fr)]">
      <aside className="border-b border-white/10 p-4 lg:border-b-0 lg:border-r">
        <h2 className="font-bold text-white">Your projects</h2>
        <p className="mt-1 text-xs text-white/45">Private conversations with your project team</p>
        <nav aria-label="Project conversations" className="mt-4 space-y-2">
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
              <span className="mt-1 block truncate text-xs text-white/50">{project.worker_name}</span>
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
            <p className="mt-1 text-xs text-white/50">Project team · {activeProject?.service_name}</p>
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
          {messages.map((message) => {
            const ownMessage = message.sender_id === currentUserId;
            return (
              <article key={message.id} className={`${ownMessage ? "ml-auto border-cyan-300/20 bg-cyan-300/[0.08]" : "mr-auto border-white/10 bg-white/[0.045]"} max-w-[90%] rounded-2xl border p-3 sm:max-w-[75%]`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="font-semibold text-white">{ownMessage ? "You" : message.sender?.full_name ?? "Project team"}</span>
                  <time className="text-white/40">{new Date(message.created_at).toLocaleString()}</time>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-white/80">{message.body}</p>
              </article>
            );
          })}
          {!messages.length && (
            <div className="grid h-full min-h-48 place-content-center text-center">
              <MessageCircle className="mx-auto h-7 w-7 text-white/25" />
              <p className="mt-2 text-sm text-white/50">Ask your project team a question or share helpful details.</p>
            </div>
          )}
        </div>

        <form onSubmit={send} className="border-t border-white/10 p-4 sm:p-5">
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={4000}
              rows={3}
              aria-label="Write a message to the project team"
              className="min-w-0 flex-1 resize-y rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-cyan-300/40"
              placeholder="Ask a question or share project information…"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-cyan-300 px-4 text-sm font-bold text-slate-950 disabled:opacity-50"
            >
              <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-white/40">Only you and the authorized project team can access this conversation.</p>
          {activeProject && (
            <Link href={`/customer/projects/${activeProject.id}`} className="mt-3 inline-flex text-xs text-cyan-200 hover:underline">
              View project progress and approved files
            </Link>
          )}
        </form>
      </section>
    </div>
  );
}
