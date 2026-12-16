# Black Market Digital Studio — Security Testing Guide

## Automated Test Suite

Run the complete automated security test suite using Vitest:

```bash
npm test
```

## Covered Security Domains (Module 12)

1. **`tests/security-auth.test.ts` — Authentication Security**
   - Customer email registration & rejection of `role` injection (`403`)
   - Customer Google sign-in & profile linking
   - Staff Google sign-in allowed with valid invitation; blocked without invitation (even on matching corporate domain)
   - Invalid OAuth callback safe handling
   - Expired, reused, and email-mismatched staff invitations
   - Suspended account blocking

2. **`tests/security-rbac.test.ts` — Role-Based Access Control**
   - Customer blocked from Admin, Finance, HR, and Worker portals (`403`)
   - Worker blocked from other workers' tasks and Finance (`403`)
   - HR blocked from Finance operations and self-approving payroll (`403`)
   - Finance blocked from modifying product pricing or assigning roles (`403`)
   - Ordinary Admin blocked from Super Admin privilege operations (`403`)

3. **`tests/security-mfa.test.ts` — Mandatory Staff MFA & Session Revocation**
   - Admin, HR, and Super Admin blocked at `aal1` and when missing verified TOTP factor (`403`)
   - Finance blocked until a passkey is registered and verified; Finance TOTP endpoints are rejected
   - Workers can access assigned work without TOTP; Worker TOTP enrollment and verification are blocked
   - First-time TOTP enrollment QR + secret + hashed recovery codes
   - Finance passkey challenge, enrollment, verification, session assurance, and reset behavior
   - Valid TOTP, invalid TOTP (`401`), expired challenge (`400`), missing factor (`403`)
   - Single-use recovery code consumption & replay rejection
   - Super Admin MFA reset (factor deletion + session revocation)

4. **`tests/security-data-rls.test.ts` — Data Isolation, Open Redirects, Log Hygiene & SQL RLS Contract**
   - Unauthenticated API rejection (`401`) and cross-role data access denials (`403`)
   - Open-redirect protection (`sanitizeRedirectPath`)
   - Audit log secret redaction (`sanitizeLogPayload`)
   - Static contract verification of `supabase/migrations/*.sql` RLS enablement, immutable `audit_logs` trigger, role-escalation trigger, payroll/finance constraints, and private storage RLS policies.

## Additional Live Verification (Staging / Supabase)

1. Apply all SQL migrations to a staging Supabase project.
2. Run typecheck (`npm run typecheck`) and production build (`npm run build`).
3. Verify live Google OAuth login, TOTP enrollment for supported staff roles,
   Finance passkey enrollment and sign-in, and `/admin/security` audit logs.
