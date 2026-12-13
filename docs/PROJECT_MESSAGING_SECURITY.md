# Project Messaging Security

## Authorization boundaries

Every read and send is checked server-side using the authenticated session:

- Workers must have an active worker account, the project-view/update
  permission, and a current `assigned_worker_id` match.
- Customers must own the project by authenticated user ID. Direct messaging is
  enabled only after a worker assignment exists.
- Admin messaging requires `projects:assign`.
- Client input cannot set `sender_id`; the API uses the verified auth context.
- Names returned to workers/customers are display names only; the conversation
  APIs do not return the other participant's email or phone.

The `project_conversations` trigger follows assignment changes. A reassigned
worker loses row access to prior conversation history immediately; the newly
assigned worker receives access to the same history. Message rows are
preserved.

## Database enforcement

Migration `016_project_communication.sql` enables RLS on the unique
project-conversation table and replaces the project-message read policy.
Customer policies admit only `CUSTOMER_VISIBLE`; worker policies admit
customer-visible and worker-team messages only when the authenticated worker
is currently assigned and active; admin-only messages require the
administrator permission. `message_type` is mapped to a constrained
visibility value by a database trigger.

Application APIs currently use the server-only Supabase service client, so
each API performs the same ownership/assignment/role checks before reading or
writing. The browser uses the public Supabase client only for authenticated,
RLS-scoped Realtime subscriptions.

## Input and duplicate protection

Message bodies are trimmed and limited to 4,000 characters, project IDs are
validated as UUIDs, sends reject cross-origin requests, and message identity
is generated from the auth context. The unique `(sender_id, client_message_id)`
constraint prevents retrying a request from creating a second message.
Notifications use their existing unique recipient/event key. A database-backed
rate limiter allows up to 30 messages per sender and project per minute and
returns HTTP 429 when exceeded.

Messages are retained; there is no message delete operation in the portal.
This implementation does not claim delivery/read status because message
read-receipt tracking is not part of this release.

## Operational checks

After applying migration 016, verify RLS using separate customer, assigned
worker, unassigned worker, and admin sessions. In particular, check that:

1. A customer cannot query another customer's project or internal messages.
2. A worker cannot access an unassigned project, including after reassignment.
3. Customer clients receive no `ADMIN_WORKER` or `INTERNAL` Realtime events.
4. An inactive worker is denied by the existing portal guard.

Automated tests assert the migration policy contract. They do not replace
those live Supabase role tests.
