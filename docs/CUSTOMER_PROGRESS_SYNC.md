# Customer Progress Synchronization

## Authoritative data

Customer project pages read the authenticated customer's projects from
`worker_projects`, then load visible milestones, approved
`customer_project_updates`, approved customer-visible deliverables, and
`CUSTOMER` project messages. API queries are filtered by the authenticated
customer ID; unapproved updates and files are excluded.

Workers can submit a titled progress update, but it stays in
`PENDING_REVIEW`. An Admin must approve it before it is shown to the customer
and before it creates a customer notification. Admin review of a deliverable
also controls whether the file becomes customer-visible.

## Progress rules

Task progress is derived by the database from each task's `weight_percent`.
Completed task weights are compared with the total task weight, and the
calculated value is capped at 95%. An Admin can mark the project complete only
after all tasks are completed and an approved deliverable exists; that action
sets project progress to 100% and publishes the completed status.

Customer-visible progress is a separate field. It is updated when an Admin
approves a customer update or a deliverable, and is set to 100% on project
completion.

## Messaging and notifications

Customers can send project messages to the assigned Worker and Admin team.
Workers can communicate with the Admin team and submit customer-facing project
messages. Admins can choose internal team or customer-facing messages.
Messages are scoped to a project, and customer queries return only
`CUSTOMER` messages for projects owned by the authenticated customer.

In-app notifications are stored with per-recipient read state. Customer and
Worker project views subscribe to recipient-scoped Supabase Realtime
notifications and reload their authorized server data when a notification
arrives. The Worker dashboard also polls every 30 seconds as a fallback.

Project notification email delivery is not yet wired to an email provider.
Staff invitation email uses the configured provider, while Supabase Auth email
also requires SMTP settings in the Supabase dashboard.
