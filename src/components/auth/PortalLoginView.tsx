"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  Landmark,
  Loader2,
  Lock,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { PORTAL_CONFIG } from "@/lib/auth/constants";
import type { PortalType } from "@/lib/types/auth";

interface PortalLoginViewProps {
  portal: PortalType;
  themeVariant: "command" | "ledger" | "people" | "studio" | "client";
}

interface PortalLoginFormProps extends PortalLoginViewProps {
  reasonKey: string;
  inviteToken?: string;
}

const REASON_MESSAGES: Record<string, { tone: "warn" | "error" | "info"; text: string }> = {
  session_expired: {
    tone: "warn",
    text: "Your session expired due to inactivity or lifetime policy. Please sign in again.",
  },
  session_revoked: {
    tone: "warn",
    text: "Your previous session was revoked. Re-authenticate to continue.",
  },
  auth_required: {
    tone: "info",
    text: "Secure authentication is required to access this portal.",
  },
  account_suspended: {
    tone: "error",
    text: "This account is suspended. Contact Black Market Security Administration.",
  },
  account_inactive: {
    tone: "error",
    text: "Worker access is inactive. Contact your administrator.",
  },
  forbidden_portal: {
    tone: "error",
    text: "Your assigned role is not authorized to access this portal.",
  },
  super_admin_email_not_allowed: {
    tone: "error",
    text: "This Super Admin login is restricted to its authorized Gmail account.",
  },
  super_admin_login_required: {
    tone: "error",
    text: "Super Admin accounts must use the dedicated Super Admin login.",
  },
  staff_invite_required: {
    tone: "error",
    text: "Staff access requires an active Super Admin invitation. Self-registration is disabled for employees.",
  },
  invalid_oauth_callback: {
    tone: "error",
    text: "Google authentication could not be verified. Please try again.",
  },
  oauth_denied: {
    tone: "warn",
    text: "Google sign-in was cancelled. Choose your account and complete sign-in to continue.",
  },
  oauth_provider_error: {
    tone: "error",
    text: "Google sign-in could not be completed. Check the Google OAuth client ID and secret in Supabase, then try again.",
  },
  verify_email: {
    tone: "info",
    text: "Verification email sent. Confirm your email address, then sign in below.",
  },
  password_updated: {
    tone: "info",
    text: "Your password has been updated. Sign in with your new credentials.",
  },
};

export function PortalLoginView({ portal, themeVariant }: PortalLoginViewProps) {
  const searchParams = useSearchParams();

  return (
    <PortalLoginForm
      portal={portal}
      themeVariant={themeVariant}
      reasonKey={searchParams.get("reason") ?? ""}
      inviteToken={searchParams.get("invite") ?? undefined}
    />
  );
}

export function PortalLoginForm({
  portal,
  themeVariant,
  reasonKey,
  inviteToken,
}: PortalLoginFormProps) {
  const config = PORTAL_CONFIG[portal];
  const isSuperAdmin = portal === "SUPER_ADMIN";
  const isWorker = portal === "WORKER";
  const isFinanceLedger = portal === "FINANCE";
  const isAdminCommand = portal === "ADMIN" && themeVariant === "command";
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reasonBanner = useMemo(() => {
    return REASON_MESSAGES[reasonKey] ?? null;
  }, [reasonKey]);

  const portalVisual = useMemo(() => {
    switch (themeVariant) {
      case "command":
        return {
          icon: ShieldCheck,
          accentBorder: "border-[#1677FF]/40",
          accentGlow: "from-[#1677FF]/20 via-[#8B5CF6]/10 to-transparent",
          pillBg: "bg-[#1677FF]/15 text-[#22D3EE] border-[#1677FF]/40",
          buttonPrimary:
            "bg-[#1677FF] hover:bg-[#1677FF]/90 focus:ring-[#1677FF]/50",
          panelTitle: isSuperAdmin
            ? "Central Command & Governance"
            : "Operations Control & Administration",
          highlights: isSuperAdmin
            ? [
                "AAL2 hardware/TOTP two-step verification enforced",
                "Immutable privilege audit logs & session revocation",
                "Invitation-only executive onboarding",
              ]
            : [
                "Invitation-only employee access with role-scoped permissions",
                "Protected administration tools and session revocation",
                "Super Admin oversight for privileged operations",
              ],
        };
      case "ledger":
        return {
          icon: Landmark,
          accentBorder: "border-[#22D3EE]/40",
          accentGlow: "from-[#22D3EE]/20 via-[#1677FF]/10 to-transparent",
          pillBg: "bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/40",
          buttonPrimary:
            "bg-[#1677FF] hover:bg-[#1677FF]/90 focus:ring-[#22D3EE]/50",
          panelTitle: "Treasury, Invoices & Dual-Control",
          highlights: [
            "Segregated financial ledger with Row Level Security",
            "Dual-control approval for refunds and payouts",
            "Invitation-only employee access with role-scoped permissions",
          ],
        };
      case "people":
        return {
          icon: Users,
          accentBorder: "border-[#8B5CF6]/40",
          accentGlow: "from-[#8B5CF6]/20 via-[#1677FF]/10 to-transparent",
          pillBg: "bg-[#8B5CF6]/15 text-[#8B5CF6] border-[#8B5CF6]/40",
          buttonPrimary:
            "bg-[#8B5CF6] hover:bg-[#8B5CF6]/90 focus:ring-[#8B5CF6]/50",
          panelTitle: "People Operations & Compliance",
          highlights: [
            "Scoped employee lifecycle, attendance, and leave records",
            "Strict separation from independent salary self-approval",
            "Encrypted audit trail for every HR action",
          ],
        };
      case "studio":
        return {
          icon: Briefcase,
          accentBorder: "border-[#22D3EE]/35",
          accentGlow: "from-[#22D3EE]/15 via-[#8B5CF6]/15 to-transparent",
          pillBg: "bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/35",
          buttonPrimary:
            "bg-[#1677FF] hover:bg-[#1677FF]/90 focus:ring-[#22D3EE]/50",
          panelTitle: "Your studio workspace",
          highlights: [
            "Private access to projects assigned to your account",
            "Update progress and move active work through review",
            "Invitation-based access tied to your verified email",
          ],
        };
      case "client":
      default:
        return {
          icon: Sparkles,
          accentBorder: "border-[#1677FF]/35",
          accentGlow: "from-[#1677FF]/20 via-[#22D3EE]/10 to-transparent",
          pillBg: "bg-[#1677FF]/15 text-[#22D3EE] border-[#1677FF]/35",
          buttonPrimary:
            "bg-[#1677FF] hover:bg-[#1677FF]/90 focus:ring-[#1677FF]/50",
          panelTitle: "Client Projects, Orders & Downloads",
          highlights: [
            "Isolated personal orders, invoices, and digital licenses",
            "Fast sign-in with verified Google identity or password",
            "Optional TOTP authenticator protection in security settings",
          ],
        };
    }
  }, [isSuperAdmin, themeVariant]);

  const PortalIcon = portalVisual.icon;

  async function handleGoogleLogin() {
    setErrorMessage(null);
    setLoadingGoogle(true);
    try {
      const response = await fetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal,
          inviteToken,
          next: config.dashboardPath,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.url) {
        setErrorMessage(data.error ?? "Unable to start Google sign-in.");
        setLoadingGoogle(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      setErrorMessage("Network error while connecting to Google authentication.");
      setLoadingGoogle(false);
    }
  }

  async function handleEmailLogin(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setLoadingEmail(true);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          portal,
          inviteToken,
          next: config.dashboardPath,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorMessage(data.error ?? "Authentication failed.");
        setLoadingEmail(false);
        return;
      }

      router.push(data.redirectTo ?? config.dashboardPath);
      router.refresh();
    } catch {
      setErrorMessage("Unable to reach authentication service.");
      setLoadingEmail(false);
    }
  }

  return (
    <main
      className={`nexora-grid-bg min-h-screen flex flex-col justify-between overflow-hidden px-4 py-6 sm:px-6 sm:py-8 lg:px-10 ${
        isSuperAdmin
          ? "super-admin-login-page"
          : isAdminCommand
          ? "admin-command-login-page"
          : isFinanceLedger
          ? "finance-ledger-login-page"
          : isWorker
          ? "worker-login-page"
          : ""
      }`}
    >
      <div
        className={`mx-auto w-full max-w-7xl flex items-center justify-between ${
          isFinanceLedger ? "finance-ledger-login-header" : ""
        }`}
      >
        <Link
          href="/"
          className="inline-flex items-center gap-3 text-sm font-semibold tracking-wider text-[#F8FAFC]/90 hover:text-[#22D3EE] transition-colors"
        >
          <span
            className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${
              isSuperAdmin
                ? "super-admin-brand-mark"
                : isAdminCommand
                ? "admin-command-brand-mark"
                : isFinanceLedger
                ? "finance-ledger-brand-mark"
                  : isWorker
                  ? "worker-brand-mark"
                : "bg-[#1677FF]/15 border border-[#1677FF]/30 text-[#62C7FF]"
            }`}
          >
            <Building2 className="h-5 w-5" />
          </span>
          <span className="leading-tight">
            <span className="block font-extrabold tracking-[0.18em]">Black Market</span>
            <span className="mt-1 block text-[9px] font-medium uppercase tracking-[0.2em] text-slate-500">
              Digital Studio
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <span
            className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-medium sm:inline-flex ${
              isSuperAdmin
                ? "super-admin-status-badge"
                : isAdminCommand
                ? "admin-command-status-badge"
                : isFinanceLedger
                ? "finance-ledger-status-badge"
                  : isWorker
                  ? "worker-status-badge"
                : "border border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-200"
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Secure access
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-semibold tracking-wider sm:text-[11px] ${
              isSuperAdmin
                ? "super-admin-command-badge"
                : isAdminCommand
                ? "admin-command-badge"
                : isFinanceLedger
                ? "finance-ledger-portal-badge"
                  : isWorker
                  ? "worker-portal-badge"
                : portalVisual.pillBg
            }`}
          >
            <Lock className="h-3 w-3" />
            {config.badge}
          </span>
        </div>
      </div>

      <div
        className={`mx-auto my-8 grid w-full max-w-7xl items-stretch gap-5 lg:grid-cols-12 lg:gap-7 ${
          isFinanceLedger ? "finance-ledger-login-layout" : ""
        } ${isWorker ? "worker-login-layout" : ""}`}
      >
        {/* Left Portal Architectural Showcase */}
        <section
          className={`relative flex flex-col justify-between overflow-hidden rounded-[1.75rem] p-7 sm:p-10 lg:col-span-7 ${
            isSuperAdmin
              ? "super-admin-hero order-2 lg:order-1"
              : isAdminCommand
              ? "admin-command-hero"
              : isFinanceLedger
              ? `nexora-card ${portalVisual.accentBorder} finance-ledger-login-hero`
              : isWorker
              ? "worker-login-hero nexora-card"
              : `nexora-card ${portalVisual.accentBorder}`
          }`}
        >
          <div
            className={
              isSuperAdmin
                ? "super-admin-hero-glow"
                : isAdminCommand
                ? "admin-command-hero-glow"
                : isFinanceLedger
                ? "finance-ledger-login-hero-glow"
                : `pointer-events-none absolute inset-0 bg-gradient-to-br ${portalVisual.accentGlow}`
            }
          />
          <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full border border-white/[0.06]" />
          <div className="pointer-events-none absolute -right-8 -top-12 h-48 w-48 rounded-full border border-white/[0.06]" />
          <div className="relative z-10 space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div
                className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 shadow-lg ${
                  isSuperAdmin
                    ? "super-admin-hero-icon"
                    : isAdminCommand
                    ? "admin-command-hero-icon"
                    : isFinanceLedger
                    ? "finance-ledger-hero-icon"
                    : isWorker
                    ? "worker-hero-icon"
                    : "bg-[#0B1120]/80 text-[#22D3EE]"
                }`}
              >
                <PortalIcon className="h-5 w-5" />
              </div>
              <span
                className={`inline-flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-[10px] font-medium ${
                  isSuperAdmin
                    ? "super-admin-verified-badge"
                    : isAdminCommand
                    ? "admin-command-verified-badge"
                    : isFinanceLedger
                    ? "finance-ledger-verified-badge"
                    : isWorker
                    ? "worker-verified-badge"
                    : "bg-[#070B14]/45 text-slate-300"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isSuperAdmin
                      ? "super-admin-status-dot"
                      : isAdminCommand
                      ? "admin-command-status-dot"
                      : isFinanceLedger
                      ? "finance-ledger-status-dot"
                      : isWorker
                      ? "worker-status-dot"
                      : "bg-emerald-400"
                  }`}
                />
                Server-verified access controls
              </span>
            </div>

            <div className="space-y-3">
              <p
                className={`text-[11px] font-semibold uppercase tracking-[0.22em] ${
                  isSuperAdmin
                    ? "super-admin-eyebrow"
                    : isAdminCommand
                    ? "admin-command-eyebrow"
                    : isFinanceLedger
                    ? "finance-ledger-eyebrow"
                    : isWorker
                    ? "worker-eyebrow"
                    : "text-[#22D3EE]"
                }`}
              >
                BLACK MARKET DIGITAL STUDIO
              </p>
              <h1 className={`max-w-2xl text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12] ${
                isWorker ? "worker-hero-title" : ""
              }`}>
                {config.name}
              </h1>
              <p className="max-w-xl text-sm leading-7 text-slate-300 sm:text-base">
                {config.description}
              </p>
            </div>

            <div className="space-y-4 border-t border-white/10 pt-5">
              <p
                className={`text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500 ${
                  isFinanceLedger ? "finance-ledger-section-label" : ""
                }`}
              >
                {portalVisual.panelTitle}
              </p>
              <ul className="space-y-3 text-sm text-slate-300">
                {portalVisual.highlights.map((item) => (
                  <li
                    key={item}
                    className={`flex items-start gap-2.5 ${
                      isWorker ? "worker-feature" : ""
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                        isSuperAdmin
                          ? "super-admin-highlight-icon"
                          : isAdminCommand
                          ? "admin-command-highlight-icon"
                          : isFinanceLedger
                          ? "finance-ledger-highlight-icon"
                          : isWorker
                          ? "worker-highlight-icon"
                          : "bg-[#22D3EE]/10"
                      }`}
                    >
                      <ShieldCheck
                        className={`h-3 w-3 ${
                          isSuperAdmin
                            ? "super-admin-accent"
                            : isAdminCommand
                            ? "admin-command-accent"
                            : isFinanceLedger
                            ? "finance-ledger-accent"
                              : isWorker
                              ? "worker-highlight-check"
                            : "text-[#22D3EE]"
                        }`}
                      />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="relative z-10 mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Lock
                className={`h-3.5 w-3.5 ${
                  isSuperAdmin
                    ? "super-admin-accent"
                    : isAdminCommand
                    ? "admin-command-accent"
                    : isFinanceLedger
                    ? "finance-ledger-accent"
                    : "text-[#8B5CF6]"
                }`}
              />
              Centralized identity · role-scoped access
            </span>
            <span>
              {config.allowSelfRegistration
                ? "Verified customer accounts"
                : "Invitation-only staff access"}
            </span>
          </div>
        </section>

        {/* Right Authentication Card */}
        <section
          className={`flex flex-col justify-center rounded-[1.75rem] p-6 sm:p-8 lg:col-span-5 lg:p-9 ${
            isSuperAdmin
              ? "super-admin-auth-card order-1 lg:order-2"
              : isAdminCommand
              ? "admin-command-auth-card"
              : isFinanceLedger
              ? "nexora-card finance-ledger-login-auth-card"
              : isWorker
              ? "worker-login-auth-card nexora-card"
              : "nexora-card"
          }`}
        >
          <div className="mb-6 space-y-2">
            <p
              className={`text-[10px] font-semibold uppercase tracking-[0.2em] ${
                isSuperAdmin
                  ? "super-admin-eyebrow"
                  : isAdminCommand
                  ? "admin-command-eyebrow"
                  : isFinanceLedger
                  ? "finance-ledger-eyebrow"
                  : isWorker
                  ? "worker-auth-eyebrow"
                  : "text-[#8B5CF6]"
              }`}
            >
              Sign in to your workspace
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
              Welcome back
            </h2>
            <p className="text-sm leading-6 text-slate-400">
              Use your verified account to continue securely.
            </p>
          </div>

          {reasonBanner && (
            <div
              role={reasonBanner.tone === "error" ? "alert" : "status"}
              className={`mb-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
                isAdminCommand
                  ? `admin-command-alert admin-command-alert-${reasonBanner.tone}`
                  : isFinanceLedger
                  ? `finance-ledger-alert finance-ledger-alert-${reasonBanner.tone}`
                  : reasonBanner.tone === "error"
                  ? "border-red-500/40 bg-red-500/10 text-red-200"
                  : reasonBanner.tone === "warn"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                  : "border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#F8FAFC]"
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{reasonBanner.text}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className={`mb-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
                isAdminCommand
                  ? "admin-command-alert admin-command-alert-error"
                  : isFinanceLedger
                  ? "finance-ledger-alert finance-ledger-alert-error"
                  : "border-red-500/40 bg-red-500/10 text-red-200"
              }`}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loadingGoogle || loadingEmail}
            className={`w-full inline-flex items-center justify-center gap-3 rounded-xl border border-white/10 px-4 py-3 text-sm font-semibold text-[#F8FAFC] transition-all hover:border-white/20 disabled:opacity-60 ${
              isSuperAdmin
                ? "super-admin-google-button"
                : isAdminCommand
                ? "admin-command-google-button"
                : isFinanceLedger
                ? "finance-ledger-google-button"
                : isWorker
                ? "worker-google-button"
                : "bg-white/[0.035] hover:bg-white/[0.07]"
            }`}
          >
            {loadingGoogle ? (
              <Loader2 className="h-4 w-4 animate-spin text-[#22D3EE]" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div
              className={`h-px flex-1 bg-white/10 ${
                isFinanceLedger ? "finance-ledger-divider" : ""
              }`}
            />
            <span
              className={`text-xs font-medium uppercase tracking-wider text-[#F8FAFC]/50 ${
                isFinanceLedger ? "finance-ledger-divider-label" : ""
              }`}
            >
              Continue with Email
            </span>
            <div
              className={`h-px flex-1 bg-white/10 ${
                isFinanceLedger ? "finance-ledger-divider" : ""
              }`}
            />
          </div>

          <form onSubmit={handleEmailLogin} className="space-y-4">
            <div>
              <label
                htmlFor={`email-${portal}`}
                className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5"
              >
                Work or Account Email
              </label>
              <input
                id={`email-${portal}`}
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isWorker ? "you@studio.com" : undefined}
                className={`nexora-input w-full rounded-xl px-4 py-3 text-sm text-[#F8FAFC] placeholder:text-[#F8FAFC]/35 ${
                  isFinanceLedger ? "finance-ledger-input" : ""
                }`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor={`password-${portal}`}
                  className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75"
                >
                  Password
                </label>
                <Link
                  href={`/auth/forgot-password?portal=${portal}`}
                  className={`text-xs font-medium hover:underline ${
                    isSuperAdmin
                      ? "super-admin-link"
                      : isAdminCommand
                      ? "admin-command-link"
                      : isFinanceLedger
                      ? "finance-ledger-link"
                      : "text-[#22D3EE]"
                  }`}
                >
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id={`password-${portal}`}
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isWorker ? "Enter your password" : undefined}
                  className={`nexora-input w-full rounded-xl px-4 py-3 pr-11 text-sm text-[#F8FAFC] placeholder:text-[#F8FAFC]/35 ${
                    isFinanceLedger ? "finance-ledger-input" : ""
                  }`}
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#F8FAFC]/50 hover:text-[#F8FAFC]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loadingEmail || loadingGoogle}
              className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#F8FAFC] shadow-lg transition-all hover:-translate-y-0.5 focus:outline-none focus:ring-2 disabled:opacity-60 ${
                isSuperAdmin
                  ? "super-admin-primary-button"
                  : isAdminCommand
                  ? "admin-command-primary-button"
                  : isFinanceLedger
                  ? "finance-ledger-primary-button"
                  : portalVisual.buttonPrimary
              }`}
            >
              {loadingEmail && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Continue with Email</span>
            </button>
          </form>

          {config.allowSelfRegistration ? (
            <p className="mt-6 text-center text-sm text-[#F8FAFC]/70">
              New to Black Market?{" "}
              <Link
                href="/customer/register"
                className="font-semibold text-[#22D3EE] hover:underline"
              >
                Create a Customer Account
              </Link>
            </p>
          ) : (
            <p
              className={`mt-6 text-center text-xs text-[#F8FAFC]/55 ${
                isFinanceLedger ? "finance-ledger-invitation-note" : ""
              }`}
            >
              {isSuperAdmin
                ? "Authorized Super Admin access requires invitation-only onboarding and TOTP two-step verification."
                : isWorker
                ? "Your Worker account activates when you accept a valid invitation and sign in with the invited email. No separate account-activation approval is required."
                : "Authorized employees only. Staff accounts are provisioned via Super Admin invitations and use role-scoped access controls."}
            </p>
          )}
        </section>
      </div>

      <footer className="mx-auto w-full max-w-6xl flex flex-wrap items-center justify-between gap-4 text-xs text-[#F8FAFC]/50">
        <span>© {new Date().getFullYear()} Black Market Digital Studio. Secure access for every workspace.</span>
        <div className="flex flex-wrap gap-4">
          <Link href="/customer/login" className={isAdminCommand ? "admin-command-footer-link" : "hover:text-[#22D3EE]"}>
            Customer
          </Link>
          <Link href="/worker/login" className={isAdminCommand ? "admin-command-footer-link" : "hover:text-[#22D3EE]"}>
            Worker
          </Link>
          <Link href="/finance/login" className={isAdminCommand ? "admin-command-footer-link" : "hover:text-[#22D3EE]"}>
            Finance
          </Link>
          <Link href="/super-admin/login" className={isAdminCommand ? "admin-command-footer-link" : "hover:text-[#22D3EE]"}>
            Super Admin
          </Link>
        </div>
      </footer>
    </main>
  );
}
