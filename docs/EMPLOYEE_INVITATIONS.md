# Black Market Digital Studio — Employee Invitation Procedure

## Security Principle

Employees cannot self-register as staff. Every employee account originates from a time-limited, single-use, email-bound invitation created by an AAL2-verified **Super Admin**.

## Invitation Lifecycle

1. Super Admin navigates to `/admin/security` (requires `SUPER_ADMIN` + `aal2` + recent MFA step-up).
2. Super Admin enters employee full name, intended work email, authorized role (`ADMIN`, `FINANCE`, `HR`, `WORKER`, or `SUPER_ADMIN`), and department.
3. Backend (`src/lib/auth/invitations.ts`) generates a 256-bit random token, stores only its SHA-256 hash in `public.staff_invitations`, sets an expiration (default 48 hours), and emails `/auth/invite?token=...`.
4. Employee opens `/auth/invite?token=...` and authenticates using Google OAuth or permitted email matching the exact invited email address.
5. Backend atomically redeems the invitation (`WHERE status = 'PENDING'`), provisions `profiles`, `user_roles` (locked to `assigned_role`), and `employee_profiles`, then enforces the assigned role's MFA setup.
6. Super Admin can revoke pending invitations at any time from `/admin/security`.

Finance employees sign in at `/finance/login`, then enroll and verify a
passkey before entering `/finance`. Other staff roles use their configured MFA
flow. The Finance page is currently a minimal landing page; it does not provide
the previous Finance dashboard or transaction tools.

## Invitation Email Delivery

The server can deliver staff invitations through Gmail API or Resend. Gmail is
preferred when all `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`,
`GMAIL_OAUTH_REFRESH_TOKEN`, and `GMAIL_SENDER_EMAIL` settings are present;
otherwise Resend is used. A partial Gmail configuration is surfaced as an
error instead of silently falling back.

For Gmail, enable the Gmail API in Google Cloud and authorize the sender
mailbox with the `gmail.send` scope only. Store the OAuth client secret and
refresh token in server-side deployment secrets (for example, Vercel
Production environment variables), never in client-side variables or source
control. Use a dedicated OAuth client rather than the Supabase sign-in client.
The sender email must be the authorized Gmail mailbox or one of its verified
send-as aliases. Gmail OAuth apps left in Testing may issue refresh tokens that
expire after seven days; publish/verify the consent screen as needed for
ongoing production use.

## Failure Protections

- **Expired tokens:** Marked `EXPIRED` and rejected.
- **Repeated callbacks:** A redeemed invitation can only be retried by the same authenticated user and matching email; all other reuse is rejected by the atomic `REDEEMED` check.
- **Email mismatch:** Rejected with `EMAIL_IDENTITY_MISMATCH` and audited.
- **Role tampering:** Recipient cannot supply or alter `assigned_role`.

Configure `RESEND_API_KEY` and a verified `EMAIL_FROM` address in the production environment to deliver invitations automatically. If provider delivery fails, the dashboard still exposes the generated invitation link for secure sharing.
