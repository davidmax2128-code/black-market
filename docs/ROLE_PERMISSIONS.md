# NEXORA Digital Studio — Role Permissions Matrix (RBAC)

Roles are stored in `public.user_roles` and enforced identically by server-side TypeScript guards (`src/lib/auth/constants.ts`, `src/lib/auth/guards.ts`) and PostgreSQL RLS policies (`supabase/migrations/001_nexora_auth_security.sql`, `002_nexora_business_tables_rls.sql`).

## Role Summary

| Role | Permitted Portal | Mandatory MFA | Key Capabilities | Explicit Restrictions |
| :--- | :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | All Portals + `/admin/security` | Yes (`aal2`) | Invite staff, assign roles (incl. Super Admin), suspend accounts, revoke sessions, MFA resets, view immutable audit logs, approve payouts & payroll | Cannot self-demote or alter own role; sensitive actions require recent MFA step-up |
| `ADMIN` | `/admin` | Yes (`aal2`) | Manage products, pricing, descriptions, orders, services, assign worker projects, approve deliverables | Blocked from `/admin/security`, Super Admin role changes, merchant secrets, and payroll approval |
| `FINANCE` | `/finance` | Yes (passkey with device user verification) | View transactions, reconcile payments, view invoices, record expenses, prepare payouts & reports | Blocked from role assignment, product pricing edits, employee admin, and self-approving payouts |
| `HR` | `/hr` | Yes (`aal2`) | Manage employee records, attendance, leave, staff docs, calculate payroll, performance | Blocked from approving own salary (`chk_hr_cannot_approve_own_salary`) and customer transactions |
| `WORKER` | `/worker` | Yes (`aal2`) | View assigned projects (`assigned_worker_id = auth.uid()`), update progress, upload deliverables | Blocked from Admin, Finance, HR, other workers' projects, and broad customer data |
| `CUSTOMER` | `/customer` | Optional | Manage own profile, view own orders/invoices, entitled downloads, support tickets | Strictly isolated (`customer_id = auth.uid()`); blocked from all staff portals and role modifications |

## Database Hardening Highlights

- `trg_enforce_user_role_security`: PostgreSQL trigger blocking any non-Super-Admin or `aal1` role mutation.
- `trg_audit_logs_immutable`: Prevents `UPDATE` or `DELETE` on `public.audit_logs`.
- `chk_hr_cannot_approve_own_salary` & `chk_finance_dual_control`: Enforces dual-control at the database constraint layer.
