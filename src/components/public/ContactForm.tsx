"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button, Input } from "@/components/ui";

type FormStatus = { kind: "success" | "error"; message: string } | null;

export function ContactForm({
  initialSubject = "",
  subjectLabel = "What would you like to build?",
}: {
  initialSubject?: string;
  subjectLabel?: string;
}) {
  const [status, setStatus] = useState<FormStatus>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retryUntil, setRetryUntil] = useState<number | null>(null);
  const [retrySeconds, setRetrySeconds] = useState(0);

  useEffect(() => {
    if (retryUntil === null) {
      setRetrySeconds(0);
      return;
    }

    const updateCountdown = () => {
      const remaining = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000));
      setRetrySeconds(remaining);
      if (remaining === 0) setRetryUntil(null);
    };

    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [retryUntil]);

  function formatWait(seconds: number) {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return minutes > 0
      ? `${minutes}m ${String(remainingSeconds).padStart(2, "0")}s`
      : `${remainingSeconds}s`;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (retryUntil !== null && retryUntil > Date.now()) return;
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
      const result = (await response.json()) as {
        error?: string;
        code?: string;
        emailNotification?: "SENT" | "FAILED";
      };
      if (!response.ok) {
        if (result.code === "RATE_LIMITED") {
          const retryAfter = Number(response.headers.get("Retry-After"));
          if (Number.isFinite(retryAfter) && retryAfter > 0) {
            setRetryUntil(Date.now() + Math.ceil(retryAfter) * 1000);
          }
          setStatus({
            kind: "error",
            message: "Your message was not sent because the short-term message limit was reached. Please wait before trying again.",
          });
          return;
        }
        setStatus({
          kind: "error",
          message: result.error ?? "Your message could not be sent. Please try again.",
        });
        return;
      }
      form.reset();
      setRetryUntil(null);
      setStatus({
        kind: "success",
        message:
          result.emailNotification === "FAILED"
            ? "Your inquiry is saved in our support inbox, but the notification email could not be delivered. Our team can still respond through the portal."
            : "Thanks for reaching out. Your inquiry has been sent to our team.",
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
    <form
      onSubmit={handleSubmit}
      className="grid gap-4"
      aria-describedby={
        retrySeconds > 0
          ? "contact-form-status contact-form-retry"
          : "contact-form-status"
      }
    >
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
        {subjectLabel}
        <Input
          name="subject"
          defaultValue={initialSubject}
          required
          minLength={3}
          maxLength={120}
        />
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
                ? "rounded-lg border border-red-300/20 bg-red-300/[0.06] p-3 text-sm text-red-100"
                : "rounded-lg border border-emerald-300/20 bg-emerald-300/[0.06] p-3 text-sm text-emerald-100"
            }
          >
            {status.message}
          </p>
        )}
      </div>
      {retrySeconds > 0 && (
        <p id="contact-form-retry" aria-live="off" className="text-xs text-slate-400">
          Sending is paused to prevent spam. You can try again in {formatWait(retrySeconds)}.
        </p>
      )}
      <Button type="submit" disabled={submitting || retrySeconds > 0} className="min-h-12 w-full sm:w-fit">
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
        {submitting
          ? "Sending…"
          : retrySeconds > 0
            ? `Try again in ${formatWait(retrySeconds)}`
            : "Send message"}
      </Button>
      <p className="text-xs leading-5 text-slate-500">
        We use your details only to respond to this inquiry.
      </p>
    </form>
  );
}
