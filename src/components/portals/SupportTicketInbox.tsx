"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Headphones, Loader2, MessageSquareText, RefreshCw, Send } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";

type TicketStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

interface TicketMessage {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
  sender?: { full_name: string | null } | null;
}

interface SupportTicket {
  id: string;
  customer_id: string;
  subject: string;
  description: string;
  status: TicketStatus;
  assigned_worker_id: string | null;
  created_at: string;
  updated_at: string;
  customer?: { full_name: string | null; email: string } | null;
  worker?: { id: string; full_name: string | null; email: string } | null;
  messages: TicketMessage[];
}

interface WorkerOption {
  id: string;
  full_name: string | null;
  email: string;
  employee?: { employee_code: string | null } | null;
}

const STATUSES: Record<TicketStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

function statusTone(status: TicketStatus): "info" | "warning" | "success" | "neutral" {
  if (status === "OPEN") return "info";
  if (status === "IN_PROGRESS") return "warning";
  if (status === "RESOLVED") return "success";
  return "neutral";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function SupportTicketInbox({ mode }: { mode: "admin" | "worker" }) {
  const endpoint =
    mode === "admin"
      ? "/api/admin/support-tickets"
      : "/api/portals/worker/support-tickets";
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [workers, setWorkers] = useState<WorkerOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [assignedWorkerId, setAssignedWorkerId] = useState("");
  const [status, setStatus] = useState<TicketStatus>("OPEN");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    const payload = (await response.json()) as {
      tickets?: SupportTicket[];
      workers?: WorkerOption[];
      error?: string;
    };
    if (!response.ok) throw new Error(payload.error ?? "Could not load support tickets.");
    setTickets(payload.tickets ?? []);
    setWorkers(payload.workers ?? []);
    setSelectedId((current) =>
      payload.tickets?.some((ticket) => ticket.id === current)
        ? current
        : payload.tickets?.[0]?.id ?? ""
    );
    setError(null);
  }, [endpoint]);

  useEffect(() => {
    let active = true;
    loadInbox()
      .catch((cause) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load support tickets.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadInbox]);

  const selected = tickets.find((ticket) => ticket.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    setAssignedWorkerId(selected.assigned_worker_id ?? "");
    setStatus(selected.status);
  }, [selected]);

  const filteredTickets = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tickets.filter((ticket) => {
      const matchesStatus = statusFilter === "ALL" || ticket.status === statusFilter;
      const matchesSearch =
        !query ||
        [
          ticket.subject,
          ticket.description,
          ticket.customer?.full_name ?? "",
          ticket.customer?.email ?? "",
        ].some((value) => value.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [tickets, search, statusFilter]);

  async function refreshInbox() {
    setError(null);
    setErrorCode(null);
    setNotice(null);
    try {
      await loadInbox();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh support tickets.");
    }
  }

  async function saveAssignment() {
    if (!selected || mode !== "admin") return;
    setSavingAssignment(true);
    setError(null);
    setErrorCode(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticketId: selected.id,
          assignedWorkerId: assignedWorkerId || null,
          status,
        }),
      });
      const payload = (await response.json()) as { error?: string; code?: string };
      if (!response.ok) {
        setErrorCode(payload.code ?? null);
        throw new Error(payload.error ?? "Could not update this support ticket.");
      }
      setNotice("Worker assignment and ticket status saved.");
      try {
        await loadInbox();
      } catch {
        setError("The assignment was saved, but the inbox could not refresh. Use Refresh to reload it.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this support ticket.");
    } finally {
      setSavingAssignment(false);
    }
  }

  async function sendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !reply.trim()) return;
    setBusy(true);
    setError(null);
    setErrorCode(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId: selected.id, body: reply }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not save your reply.");
      setReply("");
      setNotice("Reply saved to the customer support thread.");
      try {
        await loadInbox();
      } catch {
        setError("Your reply was saved, but the inbox could not refresh. Use Refresh to reload it.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your reply.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="nexora-card flex items-center gap-3 rounded-2xl p-6 text-sm text-white/60">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading support tickets…
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <p className="text-sm text-white/55">
          {mode === "admin"
            ? "Assign customer tickets to active Workers and follow the conversation."
            : "Only customer support tickets assigned to your Worker account are shown."}
        </p>
        <Button variant="secondary" onClick={() => void refreshInbox()}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-300/20 bg-red-300/[0.06] p-3 text-sm text-red-100">
          {error}
          {errorCode === "MFA_STEPUP_REQUIRED" && (
            <Link href="/settings/security" className="ml-2 font-semibold underline underline-offset-2">
              Verify MFA in Security Settings
            </Link>
          )}
        </p>
      )}
      {notice && (
        <p role="status" aria-live="polite" className="rounded-xl border border-white/15 bg-white/[0.04] p-3 text-sm text-white/80">
          {notice}
        </p>
      )}

      <div className="grid min-h-[36rem] overflow-hidden rounded-2xl border border-white/10 bg-[#0B0B0B] lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="border-b border-white/10 p-4 lg:border-b-0 lg:border-r">
          <div className="mb-4 flex items-center gap-2">
            <Headphones className="h-5 w-5 text-white/75" aria-hidden="true" />
            <h2 className="font-semibold text-white">Support inbox</h2>
            <Badge className="ml-auto">{tickets.length}</Badge>
          </div>
          <label className="mb-3 block">
            <span className="sr-only">Search support tickets</span>
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search customer or subject"
              aria-label="Search support tickets"
            />
          </label>
          <label className="mb-4 block">
            <span className="sr-only">Filter support tickets by status</span>
            <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="ALL">All statuses</option>
              {Object.entries(STATUSES).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </label>
          <div className="max-h-[36rem] space-y-2 overflow-y-auto" aria-label="Support tickets">
            {filteredTickets.map((ticket) => (
              <button
                type="button"
                key={ticket.id}
                onClick={() => {
                  setSelectedId(ticket.id);
                  setError(null);
                  setNotice(null);
                }}
                aria-current={selectedId === ticket.id ? "true" : undefined}
                className={`w-full rounded-xl border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
                  selectedId === ticket.id
                    ? "border-white/30 bg-white/[0.08]"
                    : "border-white/10 bg-white/[0.02] hover:bg-white/[0.05]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-white">
                    {ticket.customer?.full_name || ticket.customer?.email || "Customer"}
                  </span>
                  <Badge tone={statusTone(ticket.status)}>{STATUSES[ticket.status]}</Badge>
                </div>
                <span className="mt-1 block truncate text-xs text-white/60">{ticket.subject}</span>
                <span className="mt-2 block text-[11px] text-white/40">{formatDate(ticket.updated_at)}</span>
              </button>
            ))}
            {!filteredTickets.length && (
              <p className="rounded-xl border border-dashed border-white/15 p-5 text-center text-sm text-white/50">
                {tickets.length ? "No tickets match these filters." : "No support tickets are available yet."}
              </p>
            )}
          </div>
        </aside>

        <div className="min-w-0 p-4 sm:p-6">
          {!selected ? (
            <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
              <MessageSquareText className="h-8 w-8 text-white/60" aria-hidden="true" />
              <h2 className="mt-3 font-semibold text-white">Select a support ticket</h2>
              <p className="mt-1 text-sm text-white/50">Choose a ticket to review its conversation.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <header className="border-b border-white/10 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-bold text-white">{selected.subject}</h2>
                    <p className="mt-1 text-sm text-white/60">
                      {selected.customer?.full_name || "Customer"}
                      {selected.customer?.email ? ` · ${selected.customer.email}` : ""}
                    </p>
                  </div>
                  <Badge tone={statusTone(selected.status)}>{STATUSES[selected.status]}</Badge>
                </div>
                <p className="mt-3 text-xs text-white/40">Opened {formatDate(selected.created_at)}</p>
              </header>

              {mode === "admin" && (
                <section className="rounded-xl border border-white/10 bg-white/[0.025] p-4" aria-label="Ticket assignment">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-xs font-medium text-white/60">
                      Assigned Worker
                      <Select value={assignedWorkerId} onChange={(event) => setAssignedWorkerId(event.target.value)}>
                        <option value="">Unassigned</option>
                        {workers.map((worker) => (
                          <option key={worker.id} value={worker.id}>
                            {worker.full_name || worker.email}
                            {worker.employee?.employee_code ? ` · ${worker.employee.employee_code}` : ""}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="grid gap-1.5 text-xs font-medium text-white/60">
                      Status
                      <Select value={status} onChange={(event) => setStatus(event.target.value as TicketStatus)}>
                        {Object.entries(STATUSES).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <Button className="mt-3" onClick={() => void saveAssignment()} disabled={savingAssignment}>
                    {savingAssignment && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Save assignment and status
                  </Button>
                </section>
              )}

              <section className="space-y-3" aria-label="Support conversation">
                <article className="rounded-xl border border-white/15 bg-white/[0.04] p-4">
                  <div className="mb-2 flex items-center justify-between gap-3 text-xs text-white/50">
                    <span className="font-semibold text-white/85">Customer · Original ticket</span>
                    <time dateTime={selected.created_at}>{formatDate(selected.created_at)}</time>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-white/80">{selected.description}</p>
                </article>
                {selected.messages.map((message) => (
                  <article key={message.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white/50">
                      <span className="font-semibold text-white">{message.sender?.full_name || "Support"}</span>
                      <time dateTime={message.created_at}>{formatDate(message.created_at)}</time>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-white/75">{message.body}</p>
                  </article>
                ))}
              </section>

              {selected.status !== "CLOSED" && (
                <form onSubmit={sendReply} className="space-y-3 border-t border-white/10 pt-4">
                  <label className="grid gap-2 text-sm font-medium text-white/80">
                    Reply to customer
                    <textarea
                      value={reply}
                      onChange={(event) => setReply(event.target.value)}
                      required
                      minLength={2}
                      maxLength={4000}
                      rows={4}
                      className="w-full resize-y rounded-xl border border-white/15 bg-black/30 px-3 py-3 text-sm text-white focus-visible:border-white/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/15"
                      placeholder="Write a response for the customer."
                    />
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs text-white/45">Replies are visible to the customer in their support portal.</p>
                    <Button type="submit" disabled={busy || !reply.trim()}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                      Send reply
                    </Button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
