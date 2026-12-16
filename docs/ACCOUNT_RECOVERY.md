# Black Market Digital Studio — Account & MFA Recovery Guide

## Zero-Bypass Policy

Black Market Digital Studio contains **no master passwords, hardcoded emergency credentials, or universal recovery bypasses**. All recovery flows require verified identity ownership or authorized Super Admin intervention.

## 1. Customer Password & Account Recovery

- Navigate to `/auth/forgot-password?portal=CUSTOMER`.
- Enter your verified account email to trigger a Supabase Auth recovery email redirecting to `/auth/reset-password`.
- Setting a new password automatically revokes all active sessions across devices (`allDevices: true`).
- Customers may manage active sessions and optional MFA factors at `/settings/security`.

## 2. Employee Password Recovery

- Active employees may request a verified email password reset via `/auth/forgot-password`.
- Finance employees can use `/auth/forgot-password?portal=FINANCE`; after the
  password is updated, they return to `/finance/login`.
- Lost Finance passkeys require a Super Admin MFA reset, which revokes sessions
  and requires the employee to enroll a replacement passkey.
- Suspended accounts cannot receive password recovery links until reactivated by Super Admin.
- Password resets never bypass mandatory TOTP MFA (`aal2`) for Admin, HR, or
  Super Admin accounts. Finance users must verify their passkey; Worker
  accounts do not require TOTP.

## 3. Staff MFA Recovery (excluding Workers)

### Option A: Single-Use Recovery Code
- During MFA enrollment, 10 recovery codes are shown once and stored as SHA-256 hashes in `public.mfa_recovery_codes`.
- On `/auth/mfa/verify`, choose **"Use a recovery code instead"**.
- Using a valid code invalidates that code permanently and routes the employee directly to `/auth/mfa/enroll` to register a new authenticator device.

### Option B: Super Admin-Assisted MFA Reset
- If a staff member loses both their authenticator device and recovery codes, a Super Admin verifies the staff member out-of-band and triggers **Reset MFA** in `/admin/security`.
- `initiateAdminMfaReset()` deletes existing TOTP factors via Supabase Admin API, revokes all active sessions, sets `require_mfa_reset = true`, and logs both `mfa_security_events` and `audit_logs`.
- On next sign-in, the staff member is forced through fresh TOTP enrollment.
