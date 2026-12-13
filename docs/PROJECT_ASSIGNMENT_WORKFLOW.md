# Project Assignment Workflow

## Payment verification and queueing

Migration `013_worker_project_workflow.sql` queues eligible development orders
only when all of the following are true:

1. The order status is `PAID`.
2. At least one invoice for the order is `PAID`.
3. A wallet transaction for the order has type `ORDER_PAYMENT` and status
   `COMPLETED`.
4. The product is one of the currently supported development catalog entries:
   `website-creation`, `exe-application`, or `ppt-making`.

Order, invoice, and completed wallet-payment triggers call an idempotent
queueing function. A unique order reference prevents duplicate queue entries.
Ordinary downloadable products are excluded. Free and exceptional fulfilment
orders do not have a separate authorization workflow yet.

## Admin assignment

Admins review payment-verified queue entries at `/admin/projects`. They can
select an active Worker, set priority and a deadline, and provide internal
instructions. The assignment API calls a database function that rechecks the
Admin role, worker employment status, order, invoice, and payment evidence
before creating the project.

The database function records the assignment, project requirements, customer
reference-file metadata, milestones, queue state, order state, and
notifications. Reassignment requires an Admin and a reason; the previous
assignment remains in the history, project tasks move to the new Worker, and
both affected Workers are notified.

Admins can add tasks, review deliverables, approve or reject staged customer
updates, message participants, and complete a project. Completion is denied
until all tasks are completed and at least one approved customer-visible
deliverable exists.

## Worker completion and compensation

Migration `019_worker_completion_tracking.sql` extends the existing project
workflow with worker completion submissions, private submission-to-deliverable
links, Super Admin review history, and a separate compensation claim lifecycle.
It depends on migrations `013_worker_project_workflow.sql` and
`018_financial_management.sql`; review and apply prerequisites before enabling
the new pages or APIs.

Workers submit completion details and private files from their assigned
project. Only Super Admin can approve the completion; approval makes its
approved deliverables customer-visible. Finance can verify the agreed
compensation and prepare a payout record. A different Super Admin must approve
that record. Approval records are not proof of transfer: payout execution is
disabled, and no payment provider call is made.

Customer project APIs return only approved completion dates/statuses and the
existing approved, customer-visible deliverables. Internal review notes and
unapproved files remain private. Project completion, customer payment,
compensation eligibility, and payout-record status are tracked separately.

## Existing-data preflight

Before applying the migration, check for duplicate non-null
`worker_projects.order_id` values. The migration deliberately stops with an
error if any exist because resolving duplicates requires an operator to choose
the authoritative project; it does not merge or delete existing data.

## Current limitations

The development-product allowlist reflects the catalog currently present in
this repository. Additional products require an explicit classification and
payment-queue update. The completion-tracking migration has not been applied
to production, and no production deployment or live end-to-end run has been
performed.
