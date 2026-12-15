"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button, Input } from "@/components/ui";

type FormStatus = { kind: "success" | "error"; message: string } | null;

export function ContactForm() {
  const [status, setStatus] = useState<FormStatus>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);
    setSubmitting(true);

    const form = event.currentTarget;
    const formData = new FormData(form);
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.get("name"),
          email: formData.get("email"),
          subject: formData.get("subject"),
          message: formData.get("message"),
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setStatus({
          kind: "error",
          message: result.error ?? "Your message could not be sent. Please try again.",
        });
        return;
      }
      form.reset();
      setStatus({
        kind: "success",
        message: "Thanks for reaching out. Your message has been sent.",
      });
    } catch {
      setStatus({
        kind: "error",
        message: "Unable to reach the contact service. Please try again.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" aria-describedby="contact-form-status">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-2 text-sm text-slate-300">
          Name
          <Input name="name" autoComplete="name" required minLength={2} maxLength={100} />
        </label>
        <label className="grid gap-2 text-sm text-slate-300">
          Email
          <Input name="email" type="email" autoComplete="email" required maxLength={254} />
        </label>
      </div>
      <label className="grid gap-2 text-sm text-slate-300">
        What would you like to build?
        <Input name="subject" required minLength={3} maxLength={120} />
      </label>
      <label className="grid gap-2 text-sm text-slate-300">
        Project details
        <textarea
          name="message"
          required
          minLength={10}
          maxLength={5000}
          rows={5}
          className="w-full resize-y rounded-lg border border-white/15 bg-[#070B14] px-3 py-3 text-sm text-white placeholder:text-slate-500 focus-visible:border-[#22D3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]/30"
          placeholder="Tell us about your goals, timeline, or questions."
        />
      </label>
      <div id="contact-form-status" aria-live="polite" aria-atomic="true">
        {status && (
          <p
            role={status.kind === "error" ? "alert" : "status"}
            className={
              status.kind === "error"
                ? "text-sm text-red-200"
                : "text-sm text-emerald-200"
            }
          >
            {status.message}
          </p>
        )}
      </div>
      <Button type="submit" disabled={submitting} className="min-h-12 w-full sm:w-fit">
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        {submitting ? "Sending…" : "Send message"}
      </Button>
      <p className="text-xs leading-5 text-slate-500">
        We use your details only to respond to this inquiry.
      </p>
    </form>
  );
}
