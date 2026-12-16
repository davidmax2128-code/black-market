# Worker Profile Management

## Data ownership

Worker accounts continue to use the existing `auth.users`, `profiles`,
`user_roles`, and `employee_profiles` records. The implementation does not
create a second worker identity or use a phone number as a login key.

Workers can change their own display name. Phone numbers are normalized and
validated with `libphonenumber-js`, then saved in E.164 format directly to
`employee_contact_details`. Saving a replacement immediately updates the
worker's contact number and does not send an SMS or require a code.

Employment fields, account status, employee code, role, and work email remain
controlled by the organization. Super Admins can update only department, job
title, and employment status from `/admin/workers`; changes require recent
MFA and are recorded in the existing audit log.

## Required contact setup

After staff invitation redemption, a worker without a saved number is
redirected to `/worker/profile`. The profile route and profile APIs remain
available so setup can be completed. Other Worker Portal pages and worker APIs
are denied until a valid number has been saved.

## Migration and rollout

Apply `supabase/migrations/026_worker_phone_save_without_sms.sql` after
`020_worker_contact_management.sql`. It preserves existing worker phone
records, promotes active submitted numbers into the contact table, ends pending
SMS requests, and enables the save-only worker profile flow. Contact access
continues to use the existing Worker and staff authorization policies.
