# Project Notification System

The project messaging APIs write in-app notification events to
`project_notifications`. Each event has a stable, unique
`(recipient_id, event_key)` pair, so API retries do not duplicate it. The table
is already published to Supabase Realtime; recipients subscribe to their own
notification rows and refresh through authenticated portal APIs.

For project messages:

- Customer-visible worker messages notify the project customer and authorized
  project administrators.
- Worker-team messages notify administrators only.
- Customer messages notify the currently assigned worker and administrators.
- Admin customer-visible messages notify the customer; admin worker-team
  messages notify the assigned worker.
- Admin-only messages do not notify a worker or customer.

Assignment, reassignment, progress-update approval, and deliverable review
continue to use the event producers in the existing project workflow
migration/API routes. Reassignment does not transfer old notifications to a
new recipient.

Portals expose read/unread state for notifications using `read_at`. This
release does not add unread counts for individual messages or email delivery;
email notification configuration is not part of the current messaging path.
