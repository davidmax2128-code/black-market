"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Inbox, Loader2, Mail, MessageSquareText, RefreshCw, Send } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";

type InquiryStatus = "NEW" | "ASSIGNED" | "IN_PROGRESS" | "RESOLVED";

interface InquiryReply {
  id: string;
  sender_id: string | null;
  sender_name: string;
  body: string;
  email_delivery_status: "PENDING" | "SENT" | "FAILED";
  created_at: string;
}

interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: InquiryStatus;
  assigned_worker_id: string | null;
  created_at: string;
  updated_at: string;
  replies: InquiryReply[];
}

interface WorkerOption {
  id: string;
  full_name: string;
  email: string;
}

interface InboxPayload {
  inquiries: ContactInquiry[];
  workers?: WorkerOption[];
}

const STATUS_LABELS: Record<InquiryStatus, string> = {
  NEW: "New",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
};

function statusTone(status: InquiryStatus): "info" | "warning" | "success" | "neutral" {
  if (status === "NEW") return "info";
  if (status === "ASSIGNED") return "warning";
  if (status === "RESOLVED") return "success";
  return "neutral";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function ContactInquiryInbox({ mode }: { mode: "admin" | "worker" }) {
  const endpoint =
    mode === "admin" ? "/api/admin/inquiries" : "/api/portals/worker/inquiries";
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);
  const [workers, setWorkers] = useState<WorkerOption[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [assignedWorkerId, setAssignedWorkerId] = useState("");
  const [status, setStatus] = useState<InquiryStatus>("NEW");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [replyBody, setReplyBody] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadInbox = useCallback(async () => {
    const response = await fetch(endpoint, { cache: "no-store" });
    const payload = (await response.json()) as InboxPayload & { error?: string };
    if (!response.ok) throw new Error(payload.error ?? "Could not load contact inquiries.");
    setInquiries(payload.inquiries ?? []);
    setWorkers(payload.workers ?? []);
    setSelectedId((current) =>
      payload.inquiries?.some((inquiry) => inquiry.id === current)
        ? current
        : payload.inquiries?.[0]?.id ?? ""
    );
    setError(null);
  }, [endpoint]);

  useEffect(() => {
    let active = true;
    loadInbox()
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load contact inquiries.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [loadInbox]);

  const selected = inquiries.find((inquiry) => inquiry.id === selectedId) ?? null;

  useEffect(() => {
    if (!selected) return;
    setAssignedWorkerId(selected.assigned_worker_id ?? "");
    setStatus(selected.status);
  }, [selected]);

  const filteredInquiries = useMemo(() => {
    const query = search.trim().toLowerCase();
    return inquiries.filter((inquiry) => {
      const matchesStatus = statusFilter === "ALL" || inquiry.status === statusFilter;
      const matchesSearch =
        !query ||
        [inquiry.name, inquiry.email, inquiry.subject, inquiry.message]
          .some((value) => value.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [inquiries, search, statusFilter]);

  async function refreshInbox() {
    setRefreshing(true);
    setNotice(null);
    setErrorCode(null);
    try {
      await loadInbox();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not refresh contact inquiries.");
    } finally {
      setRefreshing(false);
    }
  }

  async function updateInquiry() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setErrorCode(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inquiryId: selected.id,
          assignedWorkerId: assignedWorkerId || null,
          status,
        }),
      });
      const payload = (await response.json()) as { error?: string; code?: string };
      if (!response.ok) {
        setErrorCode(payload.code ?? null);
        throw new Error(payload.error ?? "Could not update this inquiry.");
      }
      setNotice("Assignment and status saved. The change was recorded in the audit log.");
      await loadInbox();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update this inquiry.");
    } finally {
      setSaving(false);
    }
  }

  async function sendReply(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !replyBody.trim()) return;
    setReplying(true);
    setError(null);
    setErrorCode(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inquiryId: selected.id, body: replyBody }),
      });
      const payload = (await response.json()) as {
        error?: string;
        emailDeliveryStatus?: "SENT" | "FAILED" | "UNKNOWN";
      };
      if (!response.ok) throw new Error(payload.error ?? "Could not save your reply.");
      setReplyBody("");
      setNotice(
        payload.emailDeliveryStatus === "SENT"
          ? "Reply saved and emailed to the customer."
          : payload.emailDeliveryStatus === "FAILED"
            ? "Reply saved in the portal, but the customer email could not be delivered."
            : "Reply saved in the portal. Email delivery status could not be confirmed."
      );
      try {
        await loadInbox();
      } catch {
        setError("Your reply was saved, but the inbox could not refresh. Use Refresh to reload it.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your reply.");
    } finally {
      setReplying(false);
    }
  }

  if (loading) {
    return (
      <section className="nexora-card flex items-center gap-3 rounded-2xl p-6 text-sm text-white/60">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading inquiries…
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-white/55">
            {mode === "admin"
              ? "Review every public inquiry, assign a Worker, and manage its status."
              : "Only inquiries assigned to your Worker account are shown here."}
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => void refreshInbox()}
          disabled={refreshing}
          aria-label="Refresh inquiries"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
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
        <p role="status" aria-live="polite" className="rounded-xl border border-cyan-300/20 bg-cyan-300/[0.06] p-3 text-sm text-cyan-100">
          {notice}
        </p>
      )}

      <div className="grid min-h-[36rem] overflow-hidden rounded-2xl border border-white/10 bg-[#0B1120] lg:grid-cols-[20rem_minmax(0,1fr)]">
        <aside className="border-b border-white/10 p-4 lg:border-b-0 lg:border-r">
          <div className="mb-4 flex items-center gap-2">
            <Inbox className="h-5 w-5 text-cyan-300" aria-hidden="true" />
            <h2 className="font-semibold text-white">Inquiry inbox</h2>
            <Badge className="ml-auto">{inquiries.length}</Badge>
          </div>
          <label className="mb-3 block">
            <span className="sr-only">Search inquiries</span>
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, subject, message"
              aria-label="Search inquiries"
            />
          </label>
          <label className="mb-4 block">
            <span className="sr-only">Filter inquiries by status</span>
            <Select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter inquiries by status">
              <option value="ALL">All statuses</option>
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </label>
          <div className="max-h-[36rem] space-y-2 overflow-y-auto" aria-label="Inquiries">
            {filteredInquiries.map((inquiry) => (
              <button
                type="button"
                key={inquiry.id}
                onClick={() => {
                  setSelectedId(inquiry.id);
                  setNotice(null);
                  setError(null);
                  setErrorCode(null);
                }}
                aria-current={selectedId === inquiry.id ? "true" : undefined}
                className={`w-full rounded-xl border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#22D3EE] ${
                  selectedId === inquiry.id
                    ? "border-cyan-300/30 bg-cyan-300/[0.08]"
                    : "border-white/10 bg-white/[0.02] hover:bg-white/[0.05]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate text-sm font-semibold text-white">{inquiry.name}</span>
                  <Badge tone={statusTone(inquiry.status)}>{STATUS_LABELS[inquiry.status]}</Badge>
                </div>
                <span className="mt-1 block truncate text-xs text-white/60">{inquiry.subject}</span>
                <span className="mt-2 block text-[11px] text-white/40">{formatDate(inquiry.created_at)}</span>
              </button>
            ))}
            {!filteredInquiries.length && (
              <p className="rounded-xl border border-dashed border-white/15 p-5 text-center text-sm text-white/50">
                {inquiries.length ? "No inquiries match these filters." : "No inquiries are available yet."}
              </p>
            )}
          </div>
        </aside>

        <div className="min-w-0 p-4 sm:p-6">
          {!selected ? (
            <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
              <MessageSquareText className="h-8 w-8 text-cyan-300" aria-hidden="true" />
              <h2 className="mt-3 font-semibold text-white">Select an inquiry</h2>
              <p className="mt-1 text-sm text-white/50">Choose a message from the inbox to review its thread.</p>
            </div>
          ) : (
            <div className="space-y-5">
              <header className="border-b border-white/10 pb-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-bold text-white">{selected.subject}</h2>
                    <p className="mt-1 text-sm text-white/60">{selected.name} · {selected.email}</p>
                  </div>
                  <Badge tone={statusTone(selected.status)}>{STATUS_LABELS[selected.status]}</Badge>
                </div>
                <div className="mt-3 flex items-center gap-2 text-xs text-white/40">
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Received {formatDate(selected.created_at)}
                </div>
              </header>

              {mode === "admin" && (
                <section className="rounded-xl border border-white/10 bg-white/[0.025] p-4" aria-label="Inquiry assignment">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="grid gap-1.5 text-xs font-medium text-white/60">
                      Assigned Worker
                      <Select
                        value={assignedWorkerId}
                        onChange={(event) => {
                          const nextWorkerId = event.target.value;
                          setAssignedWorkerId(nextWorkerId);
                          if (!nextWorkerId && status === "ASSIGNED") setStatus("NEW");
                        }}
                      >
                        <option value="">Unassigned</option>
                        {workers.map((worker) => (
                          <option key={worker.id} value={worker.id}>
                            {worker.full_name || worker.email}
                          </option>
                        ))}
                      </Select>
                    </label>
                    <label className="grid gap-1.5 text-xs font-medium text-white/60">
                      Status
                      <Select value={status} onChange={(event) => setStatus(event.target.value as InquiryStatus)}>
                        {Object.entries(STATUS_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </Select>
                    </label>
                  </div>
                  <Button className="mt-3" onClick={() => void updateInquiry()} disabled={saving}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Save assignment and status
                  </Button>
                </section>
              )}

              <section className="space-y-3" aria-label="Inquiry conversation">
                <article className="rounded-xl border border-cyan-300/15 bg-cyan-300/[0.04] p-4">
                  <div className="mb-2 flex items-center justify-between gap-3 text-xs text-white/50">
                    <span className="font-semibold text-cyan-100">{selected.name} · Original inquiry</span>
                    <time dateTime={selected.created_at}>{formatDate(selected.created_at)}</time>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-white/80">{selected.message}</p>
                </article>
                {selected.replies.map((reply) => (
                  <article key={reply.id} className="rounded-xl border border-white/10 bg-white/[0.025] p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-white/50">
                      <span className="font-semibold text-white">{reply.sender_name}</span>
                      <div className="flex items-center gap-2">
                        <time dateTime={reply.created_at}>{formatDate(reply.created_at)}</time>
                        {reply.email_delivery_status === "FAILED" && (
                          <Badge tone="danger">Email failed</Badge>
                        )}
                        {reply.email_delivery_status === "PENDING" && (
                          <Badge tone="warning">Email unconfirmed</Badge>
                        )}
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-white/75">{reply.body}</p>
                  </article>
                ))}
              </section>

              <form onSubmit={sendReply} className="space-y-3 border-t border-white/10 pt-4">
                <label className="grid gap-2 text-sm font-medium text-white/80">
                  Reply to customer
                  <textarea
                    value={replyBody}
                    onChange={(event) => setReplyBody(event.target.value)}
                    required
                    minLength={2}
                    maxLength={4000}
                    rows={4}
                    className="w-full resize-y rounded-xl border border-white/15 bg-[#070B14] px-3 py-3 text-sm text-white focus-visible:border-[#22D3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/30"
                    placeholder="Write a response. It will be saved to this thread and emailed to the customer."
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-white/45">Replies are stored in the portal thread and emailed to the sender.</p>
                  <Button type="submit" disabled={replying || !replyBody.trim()}>
                    {replying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
                    Send reply
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
