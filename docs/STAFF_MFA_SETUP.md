# NEXORA Digital Studio — Mandatory Staff TOTP MFA Setup

## Policy Summary

Two-step verification (TOTP authenticator MFA) is **mandatory** for all staff roles (`SUPER_ADMIN`, `ADMIN`, `FINANCE`, `HR`, `WORKER`) and **optional** for `CUSTOMER` accounts.

- Staff sessions at `aal1` are blocked at both Next.js middleware (`src/lib/supabase/middleware.ts`), server-side page/API guards (`src/lib/auth/guards.ts`), and PostgreSQL RLS (`public.is_staff_aal2()`, `public.has_permission()`).
- No "Skip MFA" option is available to staff.
- Employees cannot silently unenroll their own MFA factor; resets require Super Admin authorization at `/admin/security`.

## 1. Enable MFA in Supabase

1. Open **Supabase Dashboard → Authentication → Multi-Factor**.
2. Enable **TOTP (App Authenticator)**.
3. Ensure JWT assurance level (`aal`) claims are enabled (default in Supabase Auth).

## 2. First-Time Staff Enrollment Flow (`/auth/mfa/enroll`)

1. Employee signs in with their invited Google or email credentials.
2. Backend detects missing verified TOTP factor (`aal1`) and redirects to `/auth/mfa/enroll`.
3. Server calls `supabase.auth.mfa.enroll({ factorType: 'totp' })`, generates a QR code and manual setup secret.
4. Employee scans QR code in **Google Authenticator**, **Microsoft Authenticator**, or any RFC 6238 TOTP app.
5. Employee submits the 6-digit code; server challenges, verifies, upgrades session to `aal2`, and issues 10 **single-use recovery codes** (displayed once; only SHA-256 hashes stored in `public.mfa_recovery_codes`).

## 3. Subsequent Logins (`/auth/mfa/verify`)

After first-factor authentication, staff are routed to `/auth/mfa/verify` until their session reaches `aal2`. Sensitive Super Admin actions in `/admin/security` also enforce a recent MFA step-up window (`MFA_STEPUP_WINDOW_SECONDS`, default 15 minutes).
