# NEXORA Digital Studio — Employee Invitation Procedure

## Security Principle

Employees cannot self-register as staff. Every employee account originates from a time-limited, single-use, email-bound invitation created by an AAL2-verified **Super Admin**.

## Invitation Lifecycle

1. Super Admin navigates to `/admin/security` (requires `SUPER_ADMIN` + `aal2` + recent MFA step-up).
2. Super Admin enters employee full name, intended work email, authorized role (`ADMIN`, `FINANCE`, `HR`, `WORKER`, or `SUPER_ADMIN`), and department.
3. Backend (`src/lib/auth/invitations.ts`) generates a 256-bit random token, stores only its SHA-256 hash in `public.staff_invitations`, sets an expiration (default 48 hours), and emails `/auth/invite?token=...`.
4. Employee opens `/auth/invite?token=...` and authenticates using Google OAuth or permitted email matching the exact invited email address.
5. Backend atomically redeems the invitation (`WHERE status = 'PENDING'`), provisions `profiles`, `user_roles` (locked to `assigned_role`), and `employee_profiles`, and forces mandatory TOTP MFA enrollment at `/auth/mfa/enroll`.
6. Super Admin can revoke pending invitations at any time from `/admin/security`.

## Failure Protections

- **Expired tokens:** Marked `EXPIRED` and rejected.
- **Repeated callbacks:** A redeemed invitation can only be retried by the same authenticated user and matching email; all other reuse is rejected by the atomic `REDEEMED` check.
- **Email mismatch:** Rejected with `EMAIL_IDENTITY_MISMATCH` and audited.
- **Role tampering:** Recipient cannot supply or alter `assigned_role`.

Configure `RESEND_API_KEY` and a verified `EMAIL_FROM` address in the production environment to deliver invitations automatically. If provider delivery fails, the dashboard still exposes the generated invitation link for secure sharing.
