"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowUpRight, Headphones, Mail, MessageCircle } from "lucide-react";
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
