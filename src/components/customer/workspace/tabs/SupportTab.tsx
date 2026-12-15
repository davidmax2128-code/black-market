"use client";

import { useState } from "react";
import { ArrowUpRight, Headphones, Mail, MessageCircle, Sparkles } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { date, text } from "../workspace-model";
import type { RecordValue, WorkspaceData } from "../workspace-model";
import { EmptyState, Field, Panel, Textarea } from "../shared";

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

  return (
    <div className="customer-support-layout">
      <Panel title="Support channels">
        <div className="customer-support-channel">
          <span><MessageCircle /></span>
          <div>
            <strong>Site support tickets</strong>
            <p>Track every request in one place.</p>
          </div>
        </div>
        <a className="customer-support-channel" href="https://t.me/nexora_support" target="_blank" rel="noreferrer">
          <span><Sparkles /></span>
          <div>
            <strong>Telegram support</strong>
            <p>@nexora_support</p>
          </div>
          <ArrowUpRight />
        </a>
        <a className="customer-support-channel" href="mailto:support@nexoradigital.studio">
          <span><Mail /></span>
          <div>
            <strong>Email support</strong>
            <p>support@nexoradigital.studio</p>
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
        {data.tickets.map((ticket) => (
          <div key={String(ticket.id)}>
            <span><Headphones /></span>
            <div>
              <strong>{text(ticket.subject)}</strong>
              <p>{text(ticket.description)}</p>
              <small>{date(ticket.created_at, true)}</small>
            </div>
            <em>{text(ticket.status)}</em>
          </div>
        ))}
        {!data.tickets.length && (
          <EmptyState icon={Headphones} title="No support tickets" copy="Create a ticket when you need help." />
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
