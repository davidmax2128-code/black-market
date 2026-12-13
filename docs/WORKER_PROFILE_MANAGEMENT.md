# Worker Profile Management

## Data ownership

Worker accounts continue to use the existing `auth.users`, `profiles`,
`user_roles`, and `employee_profiles` records. The implementation does not
create a second worker identity or use a phone number as a login key.

Workers can change their own display name. Phone numbers are normalized and
validated with `libphonenumber-js` and stored in E.164 format. The current
verified number is held in `employee_contact_details`; an unverified
submission is kept separately in `employee_phone_verification_requests`.
Replacing a number does not remove the previous verified contact until the
new number is actually verified.

Employment fields, account status, employee code, role, and work email remain
controlled by the organization. Super Admins can update only department, job
title, and employment status from `/admin/workers`; changes require recent
MFA and are recorded in the existing audit log.

## Required contact setup

After staff invitation redemption, a worker without a submitted number is
redirected to `/worker/profile`. The profile route and profile APIs remain
available so setup can be completed. Other Worker Portal pages and worker APIs
are denied until a valid number has been submitted. A number can remain
unverified while SMS service is unavailable; the portal states this clearly.

## OTP verification

Twilio Verify is enabled only when all of these server-side environment
variables are set:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_VERIFY_SERVICE_SID`

The service sends SMS and checks codes over HTTPS. The application never
stores OTP plaintext. Verification requests have a ten-minute local expiry,
an application resend cooldown, a daily send ceiling, and a five-attempt
verification ceiling. Twilio Verify also applies provider-side protections.

If any provider variable is missing, a valid submitted number is saved as
`PROVIDER_UNCONFIGURED`. No number is marked verified, and the profile shows
the configuration requirement. To enable SMS, add the credentials to the
server's secret store, configure the Twilio Verify service for SMS, and restart
the deployment. Do not put these values in `NEXT_PUBLIC_*` variables or commit
real values to `.env.example`.

## Migration and rollout

Apply `supabase/migrations/020_worker_contact_management.sql` to a staging
database, validate the RLS policies and OTP flow with a test number, and only
then schedule production migration and application deployment. Existing worker
accounts have no phone on file and are prompted to submit one after rollout.
This code change does not apply the migration or deploy to production.
