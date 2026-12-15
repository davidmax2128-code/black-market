"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe2,
  Layers3,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { getPasswordStrength } from "@/lib/auth/password-strength";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";

export default function CustomerRegisterPage() {
  const router = useRouter();
  const { reducedMotion: reduceMotion } = useMotionSafe();
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const passwordStrength = getPasswordStrength(password);

  async function handleGoogleSignup() {
    setError(null);
    setGoogleLoading(true);
    try {
      const res = await fetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portal: "CUSTOMER", next: "/customer/dashboard" }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setError(data.error ?? "Unable to initialize Google registration.");
        setGoogleLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error starting Google registration.");
      setGoogleLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, companyName, email, phoneNumber, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Registration failed.");
        setLoading(false);
        return;
      }

      if (data.requiresEmailVerification) {
        setSuccessMsg(
          "Account created. Check your inbox to verify your email address before signing in."
        );
        setLoading(false);
        return;
      }

      router.push(data.redirectTo ?? "/customer/dashboard");
      router.refresh();
    } catch {
      setError("Unable to reach registration service.");
      setLoading(false);
    }
  }

  return (
    <main className="customer-register-shell">
      <div className="customer-register-ambient" aria-hidden="true" />
      <header className="customer-register-header">
        <Link href="/" className="customer-register-brand">
          <span className="customer-register-brand-mark">
            <Building2 className="h-4 w-4" />
          </span>
          <span>
            <strong>Black Market</strong>
            <small>Digital Studio</small>
          </span>
        </Link>
        <span className="customer-register-portal-badge">
          <ShieldCheck className="h-3.5 w-3.5" />
          Customer portal
        </span>
      </header>

      <div className="customer-register-layout">
        <section className="customer-register-showcase">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: reduceMotion
                ? MOTION_TOKENS.duration.instant
                : MOTION_TOKENS.duration.hero,
              ease: MOTION_TOKENS.easing.standard,
            }}
            className="customer-register-showcase-copy"
          >
            <span className="customer-register-kicker">
              <Sparkles className="h-3.5 w-3.5" />
              A clearer way to create
            </span>
            <h2>
              Make room for
              <span> your next big idea.</span>
            </h2>
            <p>
              Bring your projects, orders, and digital work together in one
              secure customer workspace.
            </p>
          </motion.div>

          <div className="customer-register-stage" aria-hidden="true">
            <div className="customer-register-orbit customer-register-orbit-one" />
            <div className="customer-register-orbit customer-register-orbit-two" />
            <div className="customer-register-orb">
              <div className="customer-register-orb-core">
                <Globe2 className="h-12 w-12" strokeWidth={1.2} />
              </div>
            </div>

            <div className="customer-register-project-card">
              <div className="customer-register-project-top">
                <span className="customer-register-project-icon">
                  <Layers3 className="h-4 w-4" />
                </span>
                <span className="customer-register-live">
                  <i />
                  Workspace ready
                </span>
              </div>
              <span className="customer-register-project-label">YOUR NEXT PROJECT</span>
              <strong>Ideas into impact.</strong>
              <div className="customer-register-project-progress">
                <span />
              </div>
              <div className="customer-register-project-foot">
                <span>Private by design</span>
                <span>01 / 03</span>
              </div>
            </div>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0, x: -18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: reduceMotion
                  ? MOTION_TOKENS.duration.instant
                  : MOTION_TOKENS.duration.reveal,
                delay: MOTION_TOKENS.duration.standard * 2,
                ease: MOTION_TOKENS.easing.standard,
              }}
              className="customer-register-float-card customer-register-float-card-one"
            >
              <span className="customer-register-float-icon">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <span>
                <strong>Secure workspace</strong>
                <small>Your work, protected</small>
              </span>
            </motion.div>

            <motion.div
              initial={reduceMotion ? false : { opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: reduceMotion
                  ? MOTION_TOKENS.duration.instant
                  : MOTION_TOKENS.duration.reveal,
                delay: MOTION_TOKENS.duration.hero,
                ease: MOTION_TOKENS.easing.standard,
              }}
              className="customer-register-float-card customer-register-float-card-two"
            >
              <span className="customer-register-float-avatar">N</span>
              <span>
                <strong>All in one place</strong>
                <small>Projects · Orders · Files</small>
              </span>
            </motion.div>
          </div>

          <div className="customer-register-benefits">
            <span>
              <ShieldCheck className="h-4 w-4" />
              Private customer account
            </span>
            <span>
              <LockKeyhole className="h-4 w-4" />
              Secure sign-in
            </span>
          </div>
        </section>

        <motion.section
          initial={reduceMotion ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduceMotion
              ? MOTION_TOKENS.duration.instant
              : MOTION_TOKENS.duration.cinematic,
            delay: MOTION_TOKENS.duration.micro,
            ease: MOTION_TOKENS.easing.standard,
          }}
          className="customer-register-form-panel"
        >
          <div className="customer-register-form-card">
            <div className="customer-register-form-heading">
              <span className="customer-register-form-eyebrow">
                Start your workspace
              </span>
              <h1>Create your account</h1>
              <p>Set up your Black Market customer account in a few steps.</p>
            </div>

            {error && (
              <div
                role="alert"
                className="customer-register-alert customer-register-error"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="customer-register-alert customer-register-success"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignup}
              disabled={googleLoading || loading}
              className="customer-register-google"
            >
              {googleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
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
            <p className="mt-2 text-xs leading-5 text-white/45">
              After Google sign-in, add and verify your phone in your profile before placing an order.
            </p>

            <div className="customer-register-divider">
              <span />
              <small>or sign up with email</small>
              <span />
            </div>

            <form onSubmit={handleSubmit} className="customer-register-fields">
              <div>
                <label htmlFor="register-full-name">Full name</label>
                <input
                  id="register-full-name"
                  type="text"
                  autoComplete="name"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="register-company">Company <span>(optional)</span></label>
                <input
                  id="register-company"
                  type="text"
                  autoComplete="organization"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="register-email">Email address</label>
                <input
                  id="register-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="register-phone">Mobile phone number</label>
                <input
                  id="register-phone"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+919876543210"
                  required
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
                <small>Include your country calling code. Verification is required before ordering.</small>
              </div>

              <div>
                <label htmlFor="register-password">
                  Password <span>(10+ characters)</span>
                </label>
                <div className="customer-register-password">
                  <input
                    id="register-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    minLength={10}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-describedby="register-password-feedback"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p
                  id="register-password-feedback"
                  className="mt-2 text-xs text-slate-400"
                  aria-live="polite"
                >
                  Password strength: {passwordStrength.label}. Use at least 10
                  characters with a mix of letters, numbers, and symbols.
                </p>
                <div
                  className="mt-2 flex gap-1"
                  role="img"
                  aria-label={`Password strength: ${passwordStrength.label}`}
                >
                  {Array.from({ length: 5 }, (_, index) => (
                    <span
                      key={index}
                      aria-hidden="true"
                      className={`h-1 flex-1 rounded-full ${
                        index < passwordStrength.score
                          ? passwordStrength.score <= 1
                            ? "bg-red-400"
                            : passwordStrength.score === 2
                              ? "bg-orange-300"
                              : passwordStrength.score <= 4
                                ? "bg-amber-300"
                                : "bg-emerald-300"
                          : "bg-white/10"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || googleLoading}
                className="customer-register-submit"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Create Customer Account</span>
              </button>
            </form>

            <p className="customer-register-signin">
              Already have an account?{" "}
              <Link href="/customer/login">Sign in</Link>
            </p>
            <p className="customer-register-form-foot">
              <ShieldCheck className="h-3.5 w-3.5" />
              Your account is protected with secure, verified sign-in.
            </p>
          </div>
        </motion.section>
      </div>
    </main>
  );
}
