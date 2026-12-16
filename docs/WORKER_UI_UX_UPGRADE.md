# Worker Portal UI/UX Upgrade

## Worker dashboard

The existing `/worker` workspace remains the only worker portal. Its live
summary presents assignment and task metrics, completion and compensation
states, recent activity, upcoming deadlines, latest deliverables, recent
project messages, and notifications. Values come from the authenticated
worker's existing project and finance records; the dashboard does not use
hard-coded business counts.

The summary keeps the existing 30-second fallback refresh and project
notification realtime refresh. Worker contact verification is loaded once per
page view rather than with every dashboard polling cycle.

## Worker profile

`/worker/profile` displays the worker's existing identity, profile image when
available, employee code, work email and email-verification state, department,
job title, account/employment status, and hire date. A worker may update their
own display name and submit or verify their phone. Identity IDs, role,
employee code, email, and employment status are not editable by workers.

The profile is responsive, provides explicit loading/error/success states, and
distinguishes a current verified number from a replacement awaiting
verification. A missing SMS provider is presented as pending—not as success.

## Authorized directories

- Super Admins use `/admin/workers` to search workers, review phone
  verification and assignment/completion summaries, and edit department, job
  title, or employment status. Those edits require recent MFA and are audited.
- Finance uses `/finance/workers` to review verified contacts, compensation
  claim totals, outstanding amounts, and recorded payout history. The directory
  is read-only and does not execute transfers.

Both links are role-aware in the existing portal navigation. Existing worker
identity, assignments, messages, uploads, customer visibility, and finance
approval flows are retained.
