"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, Headphones, Loader2, Mail, MessageCircle, Send } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { date, text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { EmptyState, Field, Panel, Textarea } from "../shared";

interface TicketMessage {
  id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

interface SupportTicket {
  id: string;
  subject: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
  worker: { full_name: string | null } | null;
  messages: TicketMessage[];
}

export function Support({
  data,
  busy,
  runAction,
}: {
  data: WorkspaceData;
  busy: boolean;
  runAction: (payload: RecordValue) => Promise<unknown>;
}) {
  const [ticketDialogOpen, setTicketDialogOpen] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const [loadingMoreTickets, setLoadingMoreTickets] = useState(false);
  const [hasMoreTickets, setHasMoreTickets] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingTo, setReplyingTo] = useState<string | null>(null);

  const loadTickets = useCallback(async (offset = 0, append = false) => {
    const response = await fetch(
      `/api/portals/customer/support?offset=${offset}`,
      { cache: "no-store" }
    );
    const payload = (await response.json()) as {
      tickets?: SupportTicket[];
      error?: string;
      hasMore?: boolean;
    };
    if (!response.ok) throw new Error(payload.error ?? "Could not load your support tickets.");
    const loadedTickets = payload.tickets ?? [];
    setTickets((current) => {
      if (!append) return loadedTickets;
      const byId = new Map(current.map((ticket) => [ticket.id, ticket]));
      for (const ticket of loadedTickets) byId.set(ticket.id, ticket);
      return [...byId.values()].sort(
        (left, right) =>
          new Date(right.updated_at).getTime() -
          new Date(left.updated_at).getTime()
      );
    });
    if (!append || offset > 0) {
      setHasMoreTickets(Boolean(payload.hasMore));
    } else if (payload.hasMore) {
      setHasMoreTickets(true);
    }
    setTicketError(null);
  }, []);

  useEffect(() => {
    let active = true;
    loadTickets(0, false)
      .catch((cause) => {
        if (active) {
          setTicketError(cause instanceof Error ? cause.message : "Could not load your support tickets.");
        }
      })
      .finally(() => {
        if (active) setLoadingTickets(false);
      });
    return () => {
      active = false;
    };
  }, [loadTickets]);

  async function sendTicketReply(ticketId: string) {
    const body = replyDrafts[ticketId]?.trim();
    if (!body) return;
    setReplyingTo(ticketId);
    setTicketError(null);
    try {
      const response = await fetch("/api/portals/customer/support", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticketId, body }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Could not send your reply.");
      setReplyDrafts((current) => ({ ...current, [ticketId]: "" }));
      await loadTickets(0, true);
    } catch (cause) {
      setTicketError(cause instanceof Error ? cause.message : "Could not send your reply.");
    } finally {
      setReplyingTo(null);
    }
  }

  async function loadMoreTickets() {
    setLoadingMoreTickets(true);
    setTicketError(null);
    try {
      await loadTickets(tickets.length, true);
    } catch (cause) {
      setTicketError(
        cause instanceof Error
          ? cause.message
          : "Could not load older support tickets."
      );
    } finally {
      setLoadingMoreTickets(false);
    }
  }

  return (
    <div className="customer-support-layout">
      <Panel title="Support channels">
        <div className="customer-support-social-grid">
          <a
            className="customer-support-social-card"
            href="https://chat.whatsapp.com/IT1ONiZh6RzFWCZo16HFwA"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Join the Black Market WhatsApp support community"
          >
            <span className="customer-support-social-qr">
              <Image
                src="/images/support/whatsapp-community.png"
                alt="WhatsApp group invitation QR code"
                width={614}
                height={600}
                sizes="(max-width: 720px) 220px, 180px"
              />
            </span>
            <span className="customer-support-social-copy">
              <small>WHATSAPP COMMUNITY</small>
              <strong>Chat with our team</strong>
              <span>Scan the QR code or open the invite link.</span>
              <span className="customer-support-social-cta">
                Join WhatsApp <ArrowUpRight aria-hidden="true" />
              </span>
            </span>
          </a>
          <a
            className="customer-support-social-card"
            href="https://t.me/B_M_PROJECTS"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open the Black Market Telegram support channel"
          >
            <span className="customer-support-social-qr">
              <Image
                src="/images/support/telegram-projects.png"
                alt="Telegram QR code for @B_M_PROJECTS"
                width={768}
                height={1536}
                sizes="(max-width: 720px) 220px, 180px"
              />
            </span>
            <span className="customer-support-social-copy">
              <small>TELEGRAM</small>
              <strong>@B_M_PROJECTS</strong>
              <span>Scan the QR code or open the Telegram channel.</span>
              <span className="customer-support-social-cta">
                Open Telegram <ArrowUpRight aria-hidden="true" />
              </span>
            </span>
          </a>
        </div>
        <div className="customer-support-channel">
          <span><MessageCircle /></span>
          <div>
            <strong>Site support tickets</strong>
            <p>Track every request in one place.</p>
          </div>
        </div>
        <a className="customer-support-channel" href="mailto:support@nexoradigital.studio">
          <span><Mail /></span>
          <div>
            <strong>Email support</strong>
            <p>support@nexoradigital.studio</p>
          </div>
          <ArrowUpRight />
        </a>
        <a
          className="customer-support-channel"
          href="mailto:noreply.blackmarket.support@gmail.com"
        >
          <span><Mail /></span>
          <div>
            <strong>Gmail support</strong>
            <p>noreply.blackmarket.support@gmail.com</p>
          </div>
          <ArrowUpRight />
        </a>
        <p className="customer-support-hours">Support hours · 9:00 AM–9:00 PM daily</p>
      </Panel>

      <Panel
        title="Need help?"
        action="New support ticket"
        onAction={() => setTicketDialogOpen(true)}
      >
        <p className="customer-empty-inline">
          Create a ticket to keep your request and follow-up details together.
        </p>
      </Panel>

      <Panel title="Your tickets" className="customer-support-tickets">
        {ticketError && <p className="customer-form-error" role="alert">{ticketError}</p>}
        {loadingTickets && (
          <p className="flex items-center gap-2 text-sm text-white/60" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Loading your support tickets…
          </p>
        )}
        {tickets.map((ticket) => (
          <article key={ticket.id} className="customer-support-ticket">
            <div className="customer-support-ticket-heading">
              <span><Headphones /></span>
              <div>
                <strong>{text(ticket.subject)}</strong>
                <p>{text(ticket.description)}</p>
                <small>{date(ticket.created_at, true)}</small>
              </div>
              <em>{text(ticket.status)}</em>
            </div>
            {ticket.worker && (
              <p className="mt-3 text-xs text-white/55">
                Assigned to {ticket.worker.full_name || "a support specialist"}
              </p>
            )}
            <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
              {ticket.messages.map((message) => (
                <div key={message.id} className="rounded-lg bg-white/[0.04] p-3">
                  <p className="text-xs font-semibold text-white/55">
                    {message.sender_id === data.customerId ? "You" : ticket.worker?.full_name || "Support team"}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-white/75">{message.body}</p>
                  <time className="mt-1 block text-xs text-white/40">{date(message.created_at, true)}</time>
                </div>
              ))}
            </div>
            {ticket.status !== "CLOSED" && (
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <textarea
                  value={replyDrafts[ticket.id] ?? ""}
                  onChange={(event) =>
                    setReplyDrafts((current) => ({ ...current, [ticket.id]: event.target.value }))
                  }
                  rows={2}
                  maxLength={4000}
                  placeholder="Reply to your support ticket"
                  aria-label={`Reply to ${ticket.subject}`}
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white"
                />
                <button
                  type="button"
                  disabled={replyingTo === ticket.id || !replyDrafts[ticket.id]?.trim()}
                  onClick={() => void sendTicketReply(ticket.id)}
                  className="customer-secondary-button inline-flex items-center justify-center gap-2"
                >
                  {replyingTo === ticket.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Reply
                </button>
              </div>
            )}
          </article>
        ))}
        {!loadingTickets && !tickets.length && (
          <EmptyState icon={Headphones} title="No support tickets" copy="Create a ticket when you need help." />
        )}
        {hasMoreTickets && (
          <button
            type="button"
            className="customer-secondary-button mt-4"
            disabled={loadingMoreTickets}
            onClick={() => void loadMoreTickets()}
          >
            {loadingMoreTickets ? "Loading…" : "Load older tickets"}
          </button>
        )}
      </Panel>
      <Dialog
        open={ticketDialogOpen}
        onClose={() => setTicketDialogOpen(false)}
        title="Create a support ticket"
        overlayClassName="customer-ticket-drawer-overlay"
        className="customer-ticket-drawer"
      >
        <form
          className="customer-form-grid"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            const result = await runAction({
              action: "ticket",
              subject: String(values.get("subject")),
              description: String(values.get("description")),
            });
            if (result) {
              form.reset();
              setTicketDialogOpen(false);
              try {
                await loadTickets(0, true);
              } catch (cause) {
                setTicketError(cause instanceof Error ? cause.message : "Ticket created, but the inbox could not refresh.");
              }
            }
          }}
        >
          <Field label="Subject" name="subject" maxLength={120} required />
          <Textarea label="Describe your issue" name="description" maxLength={4000} required />
          <button type="submit" disabled={busy} className="customer-primary-button">
            {busy ? "Submitting…" : "Submit ticket"}
          </button>
        </form>
      </Dialog>
    </div>
  );
}
