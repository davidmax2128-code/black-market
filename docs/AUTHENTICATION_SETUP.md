# Black Market Digital Studio — Centralized Authentication Setup

## Overview

Black Market Digital Studio uses a single centralized identity provider powered by **Supabase Auth**, **Supabase SSR cookie sessions**, and **PostgreSQL Row Level Security (RLS)** across four portals:

- **Super Admin Portal:** `/super-admin/login` → `/admin` (including operations, finance access, and `/admin/security`)
- **Finance Portal:** `/finance/login` → `/finance`
- **Worker Portal:** `/worker/login` → `/worker`
- **Customer Portal:** `/customer/login` → `/customer/dashboard` → `/customer`

`/admin/login` is a compatibility redirect to `/super-admin/login`. All
`/admin/*` operations pages and APIs require the Super Admin role; the legacy
`ADMIN` role has no portal permissions and cannot be newly assigned.

Customer login defaults to **Remember me**, persisting the customer session for
up to 30 days. Customers can uncheck it to use the standard session policy.
This option does not change staff session or MFA requirements.

## Environment Variables

Copy `.env.example` to `.env.local` and supply project values using placeholders below:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
# Alternatively, set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
NEXT_PUBLIC_APP_URL=http://localhost:3000
# Configure a recipient UPI ID before enabling wallet top-ups.
NEXT_PUBLIC_UPI_ID=your-upi-id@bank
# Optional server-only receipt extraction; never use a NEXT_PUBLIC_ prefix.
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=gemini-2.5-flash
# Alternatively, set NEXT_PUBLIC_SITE_URL to the canonical deployment URL
ALLOWED_ORIGINS=http://localhost:3000
STAFF_WORKSPACE_DOMAIN=nexoradigital.studio
# Configure either Gmail (preferred when all values are present) or Resend.
GMAIL_OAUTH_CLIENT_ID=YOUR_GOOGLE_OAUTH_CLIENT_ID
GMAIL_OAUTH_CLIENT_SECRET=YOUR_GOOGLE_OAUTH_CLIENT_SECRET
GMAIL_OAUTH_REFRESH_TOKEN=YOUR_GOOGLE_REFRESH_TOKEN
GMAIL_SENDER_EMAIL=YOUR_GMAIL_ADDRESS
RESEND_API_KEY=YOUR_RESEND_API_KEY
EMAIL_FROM=Black Market Security <security@nexoradigital.studio>
SESSION_IDLE_TIMEOUT_SECONDS=1800
SESSION_ABSOLUTE_LIFETIME_SECONDS=43200
MFA_STEPUP_WINDOW_SECONDS=900
```

> **Security Rule:** `SUPABASE_SERVICE_ROLE_KEY` must never be prefixed with `NEXT_PUBLIC_` and must never be imported in client components.

Gmail invitation delivery uses the Gmail API with the `gmail.send` scope only.
Enable the Gmail API in Google Cloud and create a dedicated OAuth client for
mail sending (do not reuse Supabase sign-in credentials). Authorize the sender
mailbox for only `https://www.googleapis.com/auth/gmail.send`, obtain a refresh
token, and store the OAuth client ID, client secret, refresh token, and sender
address as server-only environment variables. Never commit or paste OAuth
secrets into chat. When Gmail settings are configured, Gmail is used instead
of Resend; incomplete Gmail settings are reported rather than silently falling
back to another provider.
### Wallet Receipt Evidence

Set `NEXT_PUBLIC_UPI_ID` and `GEMINI_API_KEY` in Vercel before enabling wallet
top-ups. Receipt images are stored in the private project-files bucket. With
customer consent, the server sends the image to Gemini to compare the visible
payment reference, amount, and recipient; extracted details are evidence only.
Every submitted deposit remains `PENDING` until settlement is confirmed
independently. A standard UPI QR code cannot force a payment app, so the portal
instructs customers to pay using Google Pay and upload its receipt.

For OAuth Playground token setup, add
`https://developers.google.com/oauthplayground` as the OAuth client's redirect
URI, select “Use your own OAuth credentials,” request only the `gmail.send`
scope, authorize as the intended sender, and exchange the code for a refresh
token. An external OAuth consent screen left in Testing may issue refresh
tokens that expire after seven days; follow Google's publishing and
verification requirements for ongoing production use. Add the values to
Vercel's Production environment and redeploy.
## Database Migration Order

Execute the SQL migrations in `supabase/migrations/` in order inside the Supabase SQL Editor or via `supabase db push`:

1. `supabase/migrations/001_nexora_auth_security.sql`
2. `supabase/migrations/002_nexora_business_tables_rls.sql`
3. `supabase/migrations/003_storage_and_bootstrap.sql`
4. `supabase/migrations/004_restrict_initial_super_admin_bootstrap.sql`
5. `supabase/migrations/005_provision_authorized_super_admin.sql`
6. `supabase/migrations/006_auth_table_privileges.sql`
7. `supabase/migrations/007_customer_workspace.sql`
8. `supabase/migrations/008_customer_order_quantity.sql`

## Initial Super Admin Setup

No hardcoded administrator passwords or backdoors exist. To bootstrap the very first Super Admin:

1. Sign in once with `pauldavidson2008year@gmail.com` through Google OAuth so the `auth.users` record exists.
2. Apply migration `004_restrict_initial_super_admin_bootstrap.sql` before bootstrapping. It restricts the one-time bootstrap function to trusted database administrators.
3. Apply `005_provision_authorized_super_admin.sql`. It provisions only the exact authorized Gmail and refuses to run if another Super Admin already exists.
4. Apply `006_auth_table_privileges.sql` so authenticated users can read their role and the server-side service role can manage all auth records.
5. Notice the bootstrap function and migration 005 both refuse to create a second Super Admin.
5. Sign in at `/super-admin/login` and complete mandatory TOTP MFA enrollment at `/auth/mfa/enroll`.

The dedicated Super Admin login is server-side restricted to
`pauldavidson2008year@gmail.com`. Other accounts cannot authenticate through
that route or use an existing Super Admin role to access protected portals.

## Production Deployment Checklist

- [ ] Set `NODE_ENV=production` so session cookies use `Secure`, `HttpOnly`, and `SameSite=Lax`.
- [ ] Configure `NEXT_PUBLIC_APP_URL` and `ALLOWED_ORIGINS` to exact production HTTPS origins.
- [ ] Enable Supabase Auth **TOTP MFA** and **Google OAuth** providers.
- [ ] Verify RLS is enabled on all tables and storage buckets (`001`, `002`, `003` migrations applied).
- [ ] Confirm `SUPABASE_SERVICE_ROLE_KEY` is stored only in server secret storage.
- [ ] Configure Gmail API credentials with the send-only `gmail.send` scope, or configure `RESEND_API_KEY` for automated staff invitation delivery.
- [ ] Run `npm run typecheck`, `npm run build`, and `npm test` before release.
