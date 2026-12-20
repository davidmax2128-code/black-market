# Worker Permissions

## Required identity checks

Worker API and page authorization verifies all of the following on the
server:

- Authenticated user and active account.
- `WORKER` role.
- Active employment record.
- Required operation permission.
- Active assignment for the requested project or task.

The Worker middleware and server-side authorization guard enforce these
checks without requiring TOTP. APIs using the Supabase service-role client
must retain explicit ownership and role filters because that client bypasses
Row Level Security.

## Worker capabilities

Workers can read assigned projects and their requirements, read and update
assigned tasks through approved status transitions, submit progress updates
for Admin review, message project participants, upload deliverables to
assigned projects, and read/update their own notifications.

Workers cannot assign or reassign projects, approve deliverables or customer
updates, complete projects, modify product or order data, access Finance or HR
operations, or read another worker's project. Customer project APIs filter by
the customer ID from the authenticated server context and expose only approved
customer-facing data.

## Database enforcement

Migrations `013_worker_project_workflow.sql` and
`015_worker_access_without_totp.sql` enable scoped RLS for workflow tables and
storage objects. Worker policies require an active employee account and
assignment membership, not AAL2. Customer policies are limited to owned
projects and approved or customer-visible records. Admin review and assignment
operations use server-authorized APIs and restricted service-role functions.
