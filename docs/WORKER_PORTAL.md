# Worker Portal

## Access and routes

The Worker Portal is available at `/worker/login`, with its workspace at
`/worker/dashboard`. Supporting pages cover projects, project details, tasks,
purchases, deliverables, messages, notifications, profile, and settings.

Portal access is decided on the server. A worker must have an active account,
an active `employee_profiles` record, and the `WORKER` role. Worker login no
longer requires TOTP or an AAL2 session. Protected API routes repeat the
authorization check rather than relying on the page or navigation state.
After signing in, a worker must submit a valid international-format phone
number in `/worker/profile` before opening other Worker Portal pages or APIs.
The profile keeps verified and pending numbers separate; pending numbers are
never treated as verified.

## Workflow

Development orders enter the available-work pool only after the order and
invoice are paid and payment evidence is verified. Free orders require no
payment evidence. An active worker can claim an available order; the claim is
atomic, so only one worker can receive each project. Claiming creates the
project, requirements, initial milestones, assignment history, and
notifications in the existing database.

Workers can view available verified project briefs and only see full project
details after claiming the work. Tasks are assigned by Admins; workers can
update task status, submit project updates for review, communicate on the
project, and upload deliverables. Project progress is computed from weighted
completed tasks, not a worker-entered percentage. It remains capped at 95%
until an Admin completes the project.
The deliverables uploader accepts individual files or folders packaged as a
single ZIP (including nested folders); the folder and resulting ZIP must each
be 100 MB or smaller. Folder archives follow the same Super Admin review and
customer-visibility rules as other deliverables.
Super Admins cannot claim work for themselves, but they can assign an available
order to an active Worker from the Worker portal. Only active Worker accounts
can claim work directly. A Super Admin may update their own contact details
when their employee profile is active.
For worker-claimed projects, a Super Admin records the agreed compensation
separately before completion; claiming work does not establish a payment amount.

The Worker dashboard uses current assignment, task, deliverable, completion,
message, notification, and activity records. It highlights deadlines and
contact verification status. The profile page is the place to manage the
worker's name and phone contact; identity, role, employee code, email, and
employment status remain controlled by the existing staff account.

Workers can also submit a completion report with selected assigned tasks and
private deliverables. A Super Admin reviews the submission and may approve it,
request revisions, or reject it. Only approved deliverables become available
to the customer. Approved work can create a separate compensation claim based
on the agreed project terms.

Customers see only their own projects, approved updates, customer-facing
messages, visible milestones, and approved deliverables.
Workers can see customer contact details only in a currently assigned project.
The project API returns the customer's verified phone number, when available,
and logs the access; it does not return payment status or internal financial
records.

Finance can verify eligible compensation claims and prepare payout records.
Super Admin approval is required as a separate step, and payout execution is
disabled; a prepared or approved record does not indicate that a transfer
occurred. Gateway checkout and transfers remain unavailable pending review and
eligible adult-managed provider setup.
The Finance worker directory is read-only and returns only phone numbers that
have been verified. Super Admins can manage limited employee fields in
`/admin/workers`; role changes and security actions remain in Security Command.

## Operational notes

- Notification records and read state are stored in the database.
- Worker and customer views subscribe to recipient-scoped Supabase Realtime
  notifications and reload authorized project data when a notification arrives.
- The Worker dashboard polls every 30 seconds as a fallback if Realtime is
  unavailable.
- Migration `020_worker_contact_management.sql` must be applied before
  deploying this profile and directory update. No production migration or
  deployment is performed by this change.
- Migration `021_customer_contact_management.sql` adds the customer contact
  directory and assignment-scoped worker contact access. See
  `CUSTOMER_CONTACT_SECURITY.md` for the customer verification and role-access
  details.
- Twilio Verify is optional. Configure the three server-only `TWILIO_*` values
  in the deployment environment to send and check OTPs. If they are absent,
  the submitted number remains visibly pending and is never marked verified.
- Project workflow email notifications are not yet wired to a provider. Staff
  invitation emails use the configured provider; Supabase Auth email also
  requires SMTP settings in the Supabase dashboard.
- Migration `019_worker_completion_tracking.sql` depends on migrations `013`
  and `018`; migration `020_worker_contact_management.sql` depends on the
  existing employee identity schema. Neither new migration has been applied
  to production, and the application has not been deployed with these changes.
