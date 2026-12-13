# File Delivery Security

## Upload and storage

Worker uploads are written to the private `nexora-project-files` bucket under
project-scoped paths. The API requires an active Worker with the deliverable
permission and verifies that the project (and optional task) is assigned to
that Worker. The application allows listed file extensions and content types,
limits uploads to 100 MB, stores the file size and SHA-256 digest, and keeps
prior versions rather than overwriting them. The upload UI reports transfer
progress.

Customer reference files remain in the existing private
`nexora-private-files` bucket. Workers receive short-lived signed links only
after the API verifies their assignment. Customer download APIs separately
verify project ownership, Admin approval, and customer visibility.

## Review and customer access

New deliverables are marked `AWAITING_REVIEW` and are not customer-visible.
Only Admin review can approve, reject, or request a revision. Approval records
the review and version, updates linked task state, and enables an authorized
customer download. Revision requests retain the prior file and create or
reopen revision work.

## Important limitations

No malware scanning provider is configured. The database records this as
`NOT_CONFIGURED`, and the UI tells Admins that review is manual. Extension and
content-type checks are not a substitute for malware scanning. Do not treat
uploaded files as safe to execute or open outside a controlled environment
until scanning is configured.

The current upload flow handles submitted deliverables. Separate user-facing
sections and workflows for work-in-progress and internal reference uploads
are not implemented. Signed URLs are short-lived and should not be persisted
or shared.
