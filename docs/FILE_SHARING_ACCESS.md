# Project File-Sharing Access

Message attachments are not enabled in the project inbox. File transfer remains
in the existing project file workflows:

- Customer order/reference uploads are stored in the private
  `nexora-private-files` bucket. The worker project API verifies current
  assignment before creating a short-lived signed download URL.
- Worker deliverables are stored in the private `nexora-project-files` bucket
  under project-scoped paths. The upload API verifies assignment, validates
  extension/content type and a 100 MB size limit, computes SHA-256, preserves
  versions, and marks submissions for review.
- Customers can download only approved, customer-visible deliverables through
  an ownership-checked API that returns a short-lived signed URL.
- Project file access policies and review states are described in
  [FILE_DELIVERY_SECURITY.md](./FILE_DELIVERY_SECURITY.md).

Do not store signed URLs in messages, expose public bucket URLs, or treat an
uploaded executable/archive as safe to run. Malware scanning is not configured;
the existing review workflow reports that limitation to administrators.

Supporting reference uploads directly inside a conversation, message-linked
attachments, and attachment audit history require a separate implementation.
