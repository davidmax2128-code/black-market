# Finance Passkey Authentication

Finance users authenticate with their invited account, then verify using a
WebAuthn passkey before entering the Finance portal. TOTP remains unchanged for
Super Admin, Admin, and HR accounts.

## Passkey behavior

- Enrollment and verification require user verification by the authenticator.
- The authenticator may ask for the device's PIN or biometrics. Black Market cannot
  set, read, or recover that local PIN.
- WebAuthn challenges are stored per user and action, expire after five
  minutes, and are consumed once.
- The server verifies the configured application origin and relying-party ID.
- The database stores credential IDs, public keys, counters, and device
  metadata only. Passkey private keys remain with the authenticator.
- A second passkey can only be added after a recent Finance passkey check.
- After successful passkey verification, legacy Finance TOTP factors and
  recovery codes are removed.

## Recovery

If a Finance employee loses all passkeys, a Super Admin can use the employee MFA
reset action. It clears that employee's passkeys, revokes active sessions, and
requires passkey enrollment at the next Finance sign-in.

## Configuration and deployment

Set `NEXT_PUBLIC_APP_URL` or `NEXT_PUBLIC_SITE_URL` to the canonical HTTPS
production origin. Passkeys rely on this value for the WebAuthn origin and
relying-party ID. Apply `supabase/migrations/017_finance_passkeys.sql` before
deploying the Finance passkey routes.
