# Worker Contact Security

## Access boundaries

- Workers can read and change only their own profile/contact through the
  `/api/portals/worker/profile` API. All other worker pages and APIs require
  contact submission and continue to use the existing authenticated user ID.
- Super Admin worker-directory access requires the existing
  `portal:security` permission. Employee-field edits also require recent MFA.
- Finance directory access requires `finance:reports` and is a GET-only API.
  Its response includes a phone number only when `phone_verified_at` is set.
- Customers have no policy or API path to employee contact details.

## Database separation and RLS

Migration `020_worker_contact_management.sql` separates:

- `employee_contact_details`: current verified number and non-sensitive
  submission/verification timestamps. RLS permits the worker, Finance with
  the report permission, and Super Admin at AAL2.
- `employee_phone_verification_requests`: pending submissions and provider
  state. RLS permits only the owning active worker and Super Admin at AAL2;
  Finance cannot read pending numbers.
- `employee_profile_change_history`: phone/name change history. Only the
  owning active worker and Super Admin at AAL2 can read it; Finance cannot
  access the change history.

Authenticated database clients receive read-only grants; writes use
server-side routes and restricted service-role functions. Those routes perform
their own role, permission, and owner checks because the service role bypasses
RLS. No customer-facing profile or project API selects these tables.

## Verification safeguards

OTP plaintext is never written to the database or application logs. Twilio
credentials stay server-side; provider URLs are fixed to Twilio Verify.
Numbers are normalized and validated before the verification request is
reserved. The database serializes requests per worker, enforces a 60-second
resend cooldown and a limit of five sends per rolling day, and records at most
five code-check attempts for a request. Requests expire after ten minutes.

A number is copied to the verified contact record only after Twilio returns
`approved`. A new pending number does not replace the worker's previous
verified number. Contact history is limited to the worker and Super Admin.
Unconfigured-provider state is explicit and never grants verified status.

## Finance privacy

The Finance endpoint reads only the verified contact table and financial
claim/payout records. It does not query pending verification requests or
contact-change history. The UI shows “Not verified” instead of a submitted
number. The directory has no mutation or payout-execution endpoint.
