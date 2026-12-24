# Black Market Digital Studio

Black Market is a Next.js 15 App Router application with React 19, TypeScript, Tailwind CSS, Supabase, and Vitest. It provides customer and staff portals for managing digital-studio work and operations.

## Requirements

- Node.js 20 or newer
- npm
- A Supabase project for authentication, database, and storage

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and provide local Supabase credentials and the canonical application URL.
3. Apply the SQL migrations in `supabase/migrations/` to the Supabase project, in numerical order. Use the Supabase CLI (`supabase db push`) or the SQL editor; do not skip security/RLS migrations.
4. Start the development server with `npm run dev`.
5. Visit `http://localhost:3000`.

Do not commit `.env.local` or real credentials. The Supabase service-role key and provider secrets are server-only. Configure the same required values in Vercel Project Settings before deployment.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | https://lngcatvolfyaaucqyqph.supabase.co/rest/v1/ |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes* | sb_secret_U-HTsspH6fIHszl0qCfLlw_SRFbXsSW |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Yes* | sb_publishable_U_tL7ZMeHFQvKfXKQ0trxg_cMlSGyAi |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-only privileged Supabase access |
| `SUPER_ADMIN_EMAIL` | Yes | pauldavidson2008year@gmail.com |
| `NEXT_PUBLIC_APP_URL` | Recommended | https://nexora-digital-studio-five.vercel.app |
| `NEXT_PUBLIC_SITE_URL` | Optional | https://nexora-digital-studio-five.vercel.app|
| `ALLOWED_ORIGINS` | Optional | Comma-separated additional trusted origins |
| `GEMINI_API_KEY` | Optional | Receipt detail extraction; not a settlement signal |
| `GEMINI_MODEL` | Optional | Gemini model name (defaults to `gemini-2.5-flash`) |
| `RESEND_API_KEY` | Optional | Resend email provider |
| `EMAIL_FROM` | Optional | Sender address for outbound email |
| `CONTACT_EMAIL` | Required for inquiry email notifications | Destination inbox for new website inquiry notifications |
| `GMAIL_OAUTH_CLIENT_ID` | Optional | Gmail OAuth email provider |
| `GMAIL_OAUTH_CLIENT_SECRET` | Optional | Gmail OAuth email provider |
| `GMAIL_OAUTH_REFRESH_TOKEN` | Optional | Gmail OAuth email provider |
| `GMAIL_SENDER_EMAIL` | Optional | Gmail sender identity |
| `SESSION_IDLE_TIMEOUT_SECONDS` | Optional | Idle session limit (default: 1800) |
| `SESSION_ABSOLUTE_LIFETIME_SECONDS` | Optional | Maximum session lifetime (default: 43200) |
| `MFA_STEPUP_WINDOW_SECONDS` | Optional | MFA step-up validity (default: 900) |
| `VERCEL_URL` | Vercel-managed | Deployment hostname fallback |
| `VERCEL_PROJECT_PRODUCTION_URL` | Vercel-managed | Production hostname fallback |

`NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is required; set only the key type provisioned by your Supabase project.
Replace the placeholder `SUPER_ADMIN_EMAIL` with the designated administrator address in local and Vercel server environment settings.

## Portals

- **Customer** (`/customer`): account, project, payment, and support workflows.
- **Admin / Super Admin** (`/admin`, `/super-admin/login`): operational and privileged administration.
- **Finance** (`/finance`): financial operations and reporting.
- **HR**: the database has payroll/RBAC support, but this repository currently has no HR portal pages or payroll API routes.
- **Worker** (`/worker`): assigned project, task, and deliverable workflows.

For paid Customer orders, the checkout displays the UPI QR in `public/payment-qr.png`. Customers submit their UPI reference and may attach a private screenshot; the Customer Portal issues a pending-verification receipt. Finance reviews these submissions at `/finance/order-payments`. Only Finance approval marks the order and invoice paid. Apply `supabase/migrations/049_manual_order_payment_verification.sql` before enabling this workflow. The receipt acknowledges submission and is not confirmation of payment.

The public root route is the public site; `/customer/login` is the customer portal entry. Staff access is role-gated, and staff authentication requires the configured MFA policy.

The public contact form validates same-origin requests, limits submissions by client IP, and stores each valid inquiry in `public_contact_inquiries` before attempting the optional Resend notification. Super Admins can review and assign inquiries at `/admin/inquiries`; assignment and status changes require recent MFA and are audited. Workers can see and reply only to inquiries assigned to them at `/worker/inquiries`. Staff replies are saved to the inquiry thread and emailed to the sender; if email delivery fails, the saved reply remains visible and the delivery failure is recorded. Apply migration `027_public_contact_inquiries.sql` before using these inboxes. Set `RESEND_API_KEY`, `EMAIL_FROM` (a sender verified with Resend), and `CONTACT_EMAIL` in local/Vercel server environment settings for email notifications; no recipient address is stored in source code.

The public homepage uses lightweight CSS artwork and does not load Three.js. The theme toggle stores the selected preference in the browser. Shared interface primitives are in `src/components/ui/`; customer workspace styles are imported from `src/app/customer/customer-workspace.css`.

## Security model

- Supabase Row Level Security is the data-access boundary; apply all migrations and retain their policies.
- API routes enforce authentication, role/permission checks, trusted-origin checks, and server-side auditing where implemented.
- Staff portals use MFA protections; privileged operations must retain their step-up and dual-control requirements.
- The service-role key and third-party provider secrets must remain server-side.
- Receipt analysis is advisory only. It must not be used by itself to settle or credit a payment.
- Refund bank details are kept in the service-role-only `refund_requests` table. Authenticated users can read their own safe status through `customer_refund_request_status`, which omits account number, account name, and IFSC.

Review the security and authentication guides in `docs/` before provisioning staff or changing production access.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the local Next.js development server |
| `npm run build` | Create the production build |
| `npm run start` | Run the built production app |
| `npm run lint` | Run ESLint with the Next.js flat-compatible rules |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |

Before deploying, run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build`.

To inspect route bundles, enable the optional Next.js analyzer during a build:
`$env:ANALYZE="true"; npm run build` in PowerShell. The analyzer is disabled by default.
