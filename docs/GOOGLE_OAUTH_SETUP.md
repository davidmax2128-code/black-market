# Black Market Digital Studio — Google OAuth Setup Guide

## Architecture

Google authentication uses **Supabase Auth Google Provider** with **OAuth 2.0 Authorization Code + PKCE** handled server-side at `/auth/callback`.

- Customers may self-register and safely link their Google identity via `/customer/login` and `/customer/register`.
- Staff accounts are **never** automatically created via Google sign-in or Google Workspace email domain matching. Staff must have an active, verified invitation or existing authorized role in `public.user_roles`.

## 1. Google Cloud OAuth Web Client Configuration

1. Open **Google Cloud Console → APIs & Services → Credentials**.
2. Configure the **OAuth Consent Screen** (External for customers + staff, or Internal if restricting strictly to Google Workspace).
3. Create an **OAuth 2.0 Client ID** of type **Web application**.
4. Add **Authorized JavaScript origins**:
   - Development: `http://localhost:3000`
   - Production: `https://nexora-digital-studio-five.vercel.app`
5. Add **Authorized redirect URIs** (pointing to Supabase Auth callback):
   - Production: `https://lngcatvolfyaaucqyqph.supabase.co/auth/v1/callback`
   - Development: `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`
6. Copy the **Client ID** and **Client Secret** (keep secret out of git).

## 2. Supabase Google Provider Configuration

1. Open **Supabase Dashboard → Authentication → Providers → Google**.
2. Enable **Google**.
3. Enter your `YOUR_GOOGLE_OAUTH_CLIENT_ID` and `YOUR_GOOGLE_OAUTH_CLIENT_SECRET`.
4. Save settings.

## 3. Allowed Redirect URLs in Supabase

Under **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL:** `https://nexora-digital-studio-five.vercel.app` (or `http://localhost:3000` in local dev)
- **Redirect URLs allowlist:**
  - `http://localhost:3000/auth/callback`
  - `http://localhost:3000/auth/reset-password`
  - `https://nexora-digital-studio-five.vercel.app/auth/callback`
  - `https://nexora-digital-studio-five.vercel.app/customer/auth/callback`
  - `https://nexora-digital-studio-five.vercel.app/auth/reset-password`

## 4. Open-Redirect & Domain-Spoofing Safeguards

- `POST /api/auth/oauth` builds the callback URL exclusively from `NEXT_PUBLIC_APP_URL` and never accepts arbitrary external redirect targets from the browser.
- `sanitizeRedirectPath()` rejects protocol-relative (`//evil.com`), external (`https://`), and unallowlisted paths.
- Staff portal callbacks validate `staff_invitations` or `user_roles` server-side and immediately terminate unauthorized sessions.
