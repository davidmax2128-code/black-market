# Worker and Customer Project Communication

## What is connected

Project conversations use the existing `worker_projects` record as their
identity. Migration `016_project_communication.sql` creates one
`project_conversations` row per project and synchronizes its customer, current
worker, order, and assigning administrator from that project. Assignment and
reassignment therefore change access without replacing or deleting message
history.

The worker inbox is `/worker/messages`; a project-specific entry point is
`/worker/messages/[projectId]`. Customer inbox routes are
`/customer/messages` and `/customer/messages/[projectId]`. Project progress and
approved files remain available from the existing project pages. Admins can
supervise these conversations at `/admin/communications` alongside assignment,
deliverable review, and customer-update approval.

## Message visibility

| API message type | Database visibility | Who can read |
| --- | --- | --- |
| `CUSTOMER` | `CUSTOMER_VISIBLE` | Project customer, current worker, authorized project administrators |
| `ADMIN_WORKER` | `ADMIN_WORKER_INTERNAL` | Current worker and authorized project administrators |
| `INTERNAL` | `ADMIN_INTERNAL` | Authorized project administrators only |

The database derives visibility from `message_type` and enforces it in
Row-Level Security. The customer message API only reads and creates
`CUSTOMER` messages. The worker API requires an active assigned-worker session
and does not expose `INTERNAL` messages. The admin API requires the
`projects:assign` permission.

## Live updates and history

`project_messages` is added to the Supabase Realtime publication. The inbox
subscribes only to the selected project, then reloads the authorized message
history through its server API. Database RLS remains authoritative; a project
ID in a browser subscription is not an access grant. Inbox requests return the
latest 50 messages and accept a timestamp cursor for loading older history.

Client-generated message IDs make retries idempotent. Notifications continue
to use the existing `project_notifications` table and unique event keys.
The database-backed API limit is 30 messages per sender and project per minute.
Realtime connection failures are shown in the inbox; message sending remains
available through the server API.

## Rollout

Apply migrations through `016_project_communication.sql` to the Supabase
project before deploying this application version. Verify that
`supabase_realtime` exists and that the deployment has the standard
`SUPABASE_SERVICE_ROLE_KEY` and public Supabase URL/key configured. The service
key is server-only and must never be exposed to a browser.

This release covers authenticated text conversations. Message-level file
attachments, read receipts/unread message counters, and chat search are not
implemented here. Use the existing order-reference upload and reviewed
deliverable workflows for files; they are separate from message history.
