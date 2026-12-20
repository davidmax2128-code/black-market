# Customer Contact and Financial Access Test Report

## Automated validation

- `npm.cmd run typecheck` — passed.
- `npm.cmd test` — passed: 12 test files, 59 tests.
- `npm.cmd run build` — passed, including Next.js lint and type validation.
- `git diff --check` — passed.
- Contract tests cover mandatory registration phone input, E.164 normalization,
  role-scoped contact RLS, paid-order phone enforcement, and assignment-scoped
  worker contact access.

## Not exercised in this environment

- OTP delivery, invalid-code handling, resend limits, and expiry require
  configured Twilio Verify credentials. The local verification provider is not
  configured, so these flows were not exercised against Twilio.
- The database migration and RLS policies were not executed against PostgreSQL:
  neither `psql` nor the Supabase CLI is available locally.
- Real-account tests for cross-customer access, Finance read-only access,
  worker reassignment, and suspended-worker revocation require a migrated
  Supabase environment. The automated checks here validate code/build and
  migration contracts, not live database behavior.
- No production migration or deployment was performed.

## Deployment prerequisites

Apply `supabase/migrations/021_customer_contact_management.sql` after the
existing migrations and configure the server-side `TWILIO_*` variables before
enabling production phone verification.
