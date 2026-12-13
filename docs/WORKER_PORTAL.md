# Worker Portal

## Access and routes

The Worker Portal is available at `/worker/login`, with its workspace at
`/worker/dashboard`. Supporting pages cover projects, project details, tasks,
purchases, deliverables, messages, notifications, profile, and settings.

Portal access is decided on the server. A worker must have an active account,
an active `employee_profiles` record, and the `WORKER` role. Worker login no
longer requires TOTP or an AAL2 session. Protected API routes repeat the
authorization check rather than relying on the page or navigation state.

## Workflow

Paid development orders enter the Admin project queue only after the order,
invoice, and wallet payment records all indicate successful payment. An
authorized Admin assigns the order to an active worker. The assignment creates
the project, requirements, initial milestones, assignment history, and
notifications in the existing database.

Workers can view only projects assigned to their authenticated account. Tasks
are assigned by Admins; workers can update task status, submit project updates
for review, communicate on the project, and upload deliverables. Project
progress is computed from weighted completed tasks, not a worker-entered
percentage. It remains capped at 95% until an Admin completes the project.

Workers can also submit a completion report with selected assigned tasks and
private deliverables. A Super Admin reviews the submission and may approve it,
request revisions, or reject it. Only approved deliverables become available
to the customer. Approved work can create a separate compensation claim based
on the agreed project terms.

Customers see only their own projects, approved updates, customer-facing
messages, visible milestones, and approved deliverables.

Finance can verify eligible compensation claims and prepare payout records.
Super Admin approval is required as a separate step, and payout execution is
disabled; a prepared or approved record does not indicate that a transfer
occurred. Gateway checkout and transfers remain unavailable pending review and
eligible adult-managed provider setup.

## Operational notes

- Notification records and read state are stored in the database.
- Worker and customer views subscribe to recipient-scoped Supabase Realtime
  notifications and reload authorized project data when a notification arrives.
- The Worker dashboard polls every 30 seconds as a fallback if Realtime is
  unavailable.
- Project workflow email notifications are not yet wired to a provider. Staff
  invitation emails use the configured provider; Supabase Auth email also
  requires SMTP settings in the Supabase dashboard.
- Migration `019_worker_completion_tracking.sql` depends on migrations `013`
  and `018` and has not been applied to production. The application has not
  been deployed with this completion workflow.
