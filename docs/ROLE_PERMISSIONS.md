# Black Market Digital Studio — Role Permissions Matrix (RBAC)

Roles are stored in `public.user_roles` and enforced identically by server-side TypeScript guards (`src/lib/auth/constants.ts`, `src/lib/auth/guards.ts`) and PostgreSQL RLS policies (`supabase/migrations/001_nexora_auth_security.sql`, `002_nexora_business_tables_rls.sql`).

## Role Summary

| Role | Permitted Portal | Mandatory MFA | Key Capabilities | Explicit Restrictions |
| :--- | :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | Super Admin operations (`/admin/*`), Finance, Worker, and `/admin/security` | Yes (`aal2`) | All business and security controls, staff invitations and roles, account/session management, product and project operations, financial records and approvals, payroll approvals | Cannot self-demote or alter own role; sensitive actions require recent MFA step-up |
| `ADMIN` (legacy) | None | Yes (`aal2`) | No portal permissions; retained only for historical account records | Cannot access `/admin/*`, Finance, Worker, or assign new `ADMIN` roles |
| `FINANCE` | `/finance` | Yes (passkey with device user verification) | View verified customer/worker contacts for financial operations, view transactions, reconcile payments, view invoices, record expenses, prepare payouts & reports | Blocked from pending customer phone numbers, customer contact history, role assignment, product pricing edits, employee admin, and self-approving payouts |
| `HR` | `/hr` | Yes (`aal2`) | Manage employee records, attendance, leave, staff docs, calculate payroll, performance | Blocked from approving own salary (`chk_hr_cannot_approve_own_salary`) and customer transactions |
| `WORKER` | `/worker` | Yes (`aal2`) | View assigned projects (`assigned_worker_id = auth.uid()`), update progress, upload deliverables, access verified customer contact only in a current assignment | Blocked from Super Admin, Finance, HR, other workers' projects, customer directories, and all financial records |
| `CUSTOMER` | `/customer` | Optional | Manage and verify own phone, view own orders/invoices, entitled downloads, support tickets | Strictly isolated (`customer_id = auth.uid()`); blocked from other customer contacts, all staff portals, and role modifications |

## Database Hardening Highlights

- `trg_enforce_user_role_security`: PostgreSQL trigger blocking any non-Super-Admin or `aal1` role mutation.
- `trg_audit_logs_immutable`: Prevents normal `UPDATE` or `DELETE` on `public.audit_logs`; a token-protected Super Admin export-purge transaction can delete account-linked history only.
- `chk_hr_cannot_approve_own_salary` & `chk_finance_dual_control`: Enforces dual-control at the database constraint layer.
- `021_customer_contact_management.sql`: Keeps pending and verified phone numbers separate, restricts verified contact rows with RLS, logs privileged/assigned-project contact reads, and blocks paid orders without a verified customer phone.
- Customer contact history and pending verification requests are not visible to Finance. Worker phone access is assignment-scoped through the server API, not a broad table policy.
- Internal financial tables remain inaccessible to ordinary authenticated roles; customer order totals and invoices remain owner-scoped. See `CUSTOMER_CONTACT_SECURITY.md` for the detailed portal boundaries.

## Directory and Payment Operations

- Super Admin customer/worker directory removal requires recent MFA. It deactivates the account, revokes active sessions, removes its portal role, and records an audit event; linked invoices, payments, orders, and work history are retained. The customer's active projects are archived from customer and worker portals rather than deleted.
- Customer and worker CSV export requires recent Super Admin MFA and explicit confirmation. Each exported account is permanently deleted within 48 hours, including linked project/work, order, financial, audit, and stored-file records. The daily cleanup cron purges accounts after a 23-hour delay; apply `051_exported_account_purge.sql` and configure `CRON_SECRET` before enabling exports.
- Customer payments are submitted and reviewed directly per order. Wallet navigation, top-ups, and Finance wallet-deposit review are retired; legacy wallet records remain only for historical data and existing refund compatibility.
