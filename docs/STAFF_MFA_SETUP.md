# Black Market Digital Studio — Staff MFA Setup

## Policy Summary

TOTP is mandatory for `SUPER_ADMIN` and `HR` staff accounts. Legacy `ADMIN`
accounts retain staff MFA requirements but have no portal permissions. Finance
accounts use a required WebAuthn passkey with device user verification.
Workers do not require TOTP, and customer MFA is optional.

- Staff access is enforced by Next.js middleware and server-side guards.
- No staff role has a "Skip MFA" option.
- Staff invitations require an active Super Admin AAL2 session. Issuing an invitation does not require an additional recent-MFA step-up; all other security actions continue to require recent MFA verification.
- Employees cannot silently unenroll their own MFA factor; resets require Super Admin authorization at `/admin/security`.
- Adding another TOTP factor requires recent verification with an existing
  factor. If the existing factor is unavailable, request an authorized reset.

## TOTP staff enrollment

1. Open **Supabase Dashboard → Authentication → Multi-Factor**.
2. Enable **TOTP (App Authenticator)**.
3. Ensure JWT assurance level (`aal`) claims are enabled (default in Supabase Auth).

## Finance passkey enrollment

Finance staff sign in with their account first, then register and verify a
passkey at `/auth/passkey/enroll`. The browser asks the user's device to verify
them with its own PIN or biometrics; Black Market does not set or store that PIN.
Passkey challenges are short-lived and single-use. After verification, the
Finance session is marked as passkey-verified and legacy TOTP factors are
removed for that Finance account. Other staff roles continue using TOTP.

Lost Finance passkeys must be cleared by a Super Admin through the existing
employee MFA reset flow. That revokes sessions and requires passkey enrollment
again at the next sign-in.
