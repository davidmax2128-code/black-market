"use client";

import { useEffect, useState } from "react";

interface WorkerCompletion {
  id: string;
  project_id: string;
  order_id: string;
  project_title_snapshot: string;
  service_name_snapshot: string;
  completion_date: string;
  completion_description: string;
  tasks_completed: string;
  final_notes: string;
  status: string;
  attempt_number: number;
  submitted_at: string;
  reviewed_at: string | null;
  review_reason: string;
  delivered_at: string | null;
  compensation: {
    compensation_model: string;
    amount_cents: number;
    currency: string;
    terms: Record<string, unknown>;
    approved_by: string | null;
  } | null;
  claim: {
    amount_cents: number;
    currency: string;
    status: string;
    submitted_at: string;
    paid_at: string | null;
  } | null;
  payout: {
    amount_cents: number;
    currency: string;
    status: string;
    created_at: string;
    paid_at: string | null;
  } | null;
  deliverables: Array<{
    id: string;
    file_name: string;
    review_status: string;
    version_number: number;
    submitted_at: string;
  }>;
}

function formatAmount(amountCents: number, currency: string) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

export function WorkerCompletedProjectsClient() {
  const [submissions, setSubmissions] = useState<WorkerCompletion[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/portals/worker/completions")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.error ?? "Could not load completion history.");
        }
        if (active) setSubmissions(payload.submissions ?? []);
      })
      .catch((cause) => {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load completion history."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p className="text-sm text-white/55">Loading completion history…</p>;
  }
  if (error) {
    return <p className="text-sm text-rose-300" role="alert">{error}</p>;
  }
  if (!submissions.length) {
    return (
      <p className="nexora-card rounded-xl p-5 text-sm text-white/60">
        No completed-work submissions yet. Open an assigned project to submit
        work for review.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {submissions.map((submission) => (
        <article key={submission.id} className="nexora-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                {submission.service_name_snapshot} · Attempt {submission.attempt_number}
              </p>
              <h2 className="mt-1 text-lg font-bold text-white">
                {submission.project_title_snapshot}
              </h2>
              <p className="mt-1 text-xs text-white/50">
                Order {submission.order_id} · Project {submission.project_id}
              </p>
              <p className="mt-1 text-xs text-white/50">
                Completed {new Date(`${submission.completion_date}T00:00:00`).toLocaleDateString()} ·
                submitted {new Date(submission.submitted_at).toLocaleString()}
              </p>
            </div>
            <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-3 py-1 text-xs font-semibold text-cyan-100">
              {submission.status.replace(/_/g, " ")}
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl bg-white/[0.03] p-4">
              <h3 className="text-xs font-semibold uppercase text-white/55">
                Completion details
              </h3>
              <p className="mt-2 whitespace-pre-wrap text-sm text-white/75">
                {submission.completion_description}
              </p>
              <p className="mt-3 whitespace-pre-wrap text-xs text-white/55">
                Tasks: {submission.tasks_completed}
              </p>
              {submission.final_notes && (
                <p className="mt-3 whitespace-pre-wrap text-xs text-amber-100/70">
                  Internal notes: {submission.final_notes}
                </p>
              )}
            </div>
            <div className="rounded-xl bg-white/[0.03] p-4">
              <h3 className="text-xs font-semibold uppercase text-white/55">
                Compensation and payout
              </h3>
              {submission.compensation ? (
                <>
                  <p className="mt-2 text-sm text-white/80">
                    Agreed {submission.compensation.compensation_model.toLowerCase()} amount:{" "}
                    <strong>
                      {formatAmount(
                        submission.compensation.amount_cents,
                        submission.compensation.currency
                      )}
                    </strong>
                  </p>
                  <p className="mt-1 text-xs text-white/50">
                    Terms {submission.compensation.approved_by
                      ? "approved"
                      : "awaiting Super Admin approval"}
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-amber-100/75">
                  Agreed compensation has not been configured.
                </p>
              )}
              {submission.claim && (
                <p className="mt-3 text-xs text-white/65">
                  Claim: {submission.claim.status.replace(/_/g, " ")} ·{" "}
                  {formatAmount(submission.claim.amount_cents, submission.claim.currency)}
                </p>
              )}
              <p className="mt-2 text-xs text-white/50">
                Payout: {submission.payout?.status.replace(/_/g, " ") ?? "Not prepared"}
                {submission.payout?.paid_at
                  ? ` · paid ${new Date(submission.payout.paid_at).toLocaleDateString()}`
                  : ""}
              </p>
              <p className="mt-3 text-xs text-amber-200/75">
                Payout execution is disabled. A status is not proof of a bank transfer.
              </p>
            </div>
          </div>

          {submission.review_reason && (
            <p className="rounded-lg border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-100/80">
              Review feedback: {submission.review_reason}
            </p>
          )}

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase text-white/55">
              Submitted files
            </h3>
            <ul className="space-y-2">
              {submission.deliverables.map((file) => (
                <li
                  key={file.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/[0.03] p-3 text-sm"
                >
                  <span className="text-white/80">
                    {file.file_name} · v{file.version_number} ·{" "}
                    {file.review_status.replace(/_/g, " ")}
                  </span>
                  <a
                    href={`/api/portals/worker/deliverables/${file.id}`}
                    className="text-xs font-semibold text-[#22D3EE] underline"
                  >
                    Download
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </article>
      ))}
    </div>
  );
}
