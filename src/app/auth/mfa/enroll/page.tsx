"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";

function MfaEnrollContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const portalParam = searchParams.get("portal") ?? "SUPER_ADMIN";
  const isCustomer = portalParam === "CUSTOMER";
  const isSuperAdmin = portalParam === "SUPER_ADMIN";
  const isWorker = portalParam === "WORKER";
  const isStaff = !isCustomer;

  const [loading, setLoading] = useState(true);
  const [setupAttempt, setSetupAttempt] = useState(0);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [redirectTo, setRedirectTo] = useState<string>("/");
  const setupReady = Boolean(factorId && qrCodeDataUrl && secret);

  useEffect(() => {
    if (isWorker) {
      router.replace("/worker/login");
    }
  }, [isWorker, router]);

  useEffect(() => {
    let active = true;
    if (isWorker) {
      setFactorId(null);
      setQrCodeDataUrl(null);
      setSecret(null);
      setLoading(false);
      return () => {
        active = false;
      };
    }

    async function startEnrollment() {
      setFactorId(null);
      setQrCodeDataUrl(null);
      setSecret(null);
      try {
        const res = await fetch("/api/auth/mfa/enroll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start" }),
        });
        const data = await res.json();
        if (!active) return;

        if (
          !res.ok ||
          typeof data.factorId !== "string" ||
          typeof data.qrCodeDataUrl !== "string" ||
          typeof data.secret !== "string"
        ) {
          setError(
            typeof data.error === "string"
              ? data.error
              : "Could not start MFA enrollment. Please try again."
          );
          setLoading(false);
          return;
        }
        setFactorId(data.factorId);
        setQrCodeDataUrl(data.qrCodeDataUrl);
        setSecret(data.secret);
        setLoading(false);
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Failed to communicate with MFA enrollment service."
          );
          setLoading(false);
        }
      }
    }
    setError(null);
    setLoading(true);
    startEnrollment();
    return () => {
      active = false;
    };
  }, [isWorker, setupAttempt]);

  function retrySetup() {
    setError(null);
    setCode("");
    setCopiedSecret(false);
    setLoading(true);
    setSetupAttempt((attempt) => attempt + 1);
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) {
      setError("Authenticator setup is incomplete. Retry setup before verifying.");
      return;
    }
    setError(null);
    setVerifying(true);

    try {
      const res = await fetch("/api/auth/mfa/enroll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          factorId,
          code: code.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Invalid verification code.");
        setVerifying(false);
        return;
      }

      setRecoveryCodes(data.recoveryCodes ?? []);
      setRedirectTo(data.redirectTo ?? "/");
      setVerifying(false);
    } catch {
      setError("Network error while verifying TOTP factor.");
      setVerifying(false);
    }
  }

  async function copySecret() {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      setError("Clipboard access is unavailable. Copy the setup key manually.");
    }
  }

  if (isWorker) {
    return (
      <main className="nexora-grid-bg min-h-screen flex items-center justify-center px-4 py-12">
        <section className="w-full max-w-md nexora-card rounded-2xl border border-white/10 p-8 text-center">
          <ShieldCheck className="mx-auto h-9 w-9 text-[#22D3EE]" />
          <h1 className="mt-5 text-2xl font-bold text-[#F8FAFC]">
            Worker sign-in
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-300" role="status">
            Two-step verification is disabled for Worker accounts. Returning
            to Worker login.
          </p>
          <Link
            href="/worker/login"
            className="mt-5 inline-flex font-semibold text-[#22D3EE] underline underline-offset-4"
          >
            Return to Worker login
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="nexora-grid-bg mfa-enroll-page min-h-screen flex items-center justify-center px-4 py-8 sm:py-12">
      <div className="mfa-enroll-card">
        <header className="mfa-enroll-header">
          <div className="mfa-enroll-brand">
            <span className="mfa-enroll-brand-icon">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span>
              <strong>Black Market</strong>
              <small>ACCOUNT SECURITY</small>
            </span>
          </div>
          <span className="mfa-enroll-pill">
            <ShieldCheck className="h-3.5 w-3.5 text-[#22D3EE]" />
            {isSuperAdmin
              ? "MANDATORY SUPER ADMIN MFA"
              : isStaff
                ? "MANDATORY STAFF MFA"
                : "OPTIONAL CUSTOMER MFA"}
          </span>
        </header>

        {recoveryCodes ? (
          <div className="mfa-enroll-success">
            <div className="mfa-enroll-success-banner">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h1>
                  Two-Step Verification Activated (AAL2)
                </h1>
                <p>
                  Save these single-use recovery codes in a secure password
                  manager. They are shown only once and hashed on the server.
                </p>
              </div>
            </div>

            <div className="mfa-enroll-recovery-grid">
              {recoveryCodes.map((rc) => (
                <code key={rc}>
                  {rc}
                </code>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                router.push(redirectTo);
                router.refresh();
              }}
              className="mfa-enroll-primary"
            >
              I Have Saved My Recovery Codes — Enter Portal
            </button>
          </div>
        ) : (
          <div className="mfa-enroll-content">
            <div className="mfa-enroll-intro">
              <p className="mfa-enroll-eyebrow">SECURE YOUR ACCOUNT · STEP 1 OF 2</p>
              <h1 className="mfa-enroll-title">
                Set up two-step verification
              </h1>
              <p>
                Scan the QR code with Google Authenticator, Microsoft
                Authenticator, or another compatible app.
              </p>
            </div>

            {error && setupReady && (
              <div
                role="alert"
                className="mfa-enroll-alert"
              >
                <AlertTriangle className="h-5 w-5 shrink-0" />
                <div>
                  <strong>Verification needs attention</strong>
                  <p>{error}</p>
                </div>
              </div>
            )}

            {loading ? (
              <div className="mfa-enroll-loading" role="status" aria-live="polite">
                <Loader2 className="h-6 w-6 animate-spin text-[#22D3EE]" />
                <span>Preparing your secure authenticator setup...</span>
              </div>
            ) : setupReady ? (
              <>
                <div className="mfa-enroll-setup-grid">
                  <section className="mfa-enroll-qr-panel">
                    <p className="mfa-enroll-section-label">
                      SCAN WITH YOUR AUTHENTICATOR
                    </p>
                    <div className="mfa-enroll-qr-frame">
                      {qrCodeDataUrl && (
                        <Image
                          src={qrCodeDataUrl}
                          alt="QR code for authenticator setup"
                          width={240}
                          height={240}
                          unoptimized
                        />
                      )}
                    </div>
                    <p className="mfa-enroll-qr-help">
                      Open your authenticator app and scan this code.
                    </p>
                  </section>

                  <section className="mfa-enroll-secret-panel">
                    <p className="mfa-enroll-section-label">CAN’T SCAN?</p>
                    <h2>Enter the setup key manually</h2>
                    <p className="mfa-enroll-secret-help">
                      Add this key in your authenticator app, then enter the
                      six-digit code it generates.
                    </p>
                    <code className="mfa-enroll-secret">{secret}</code>
                    <button
                      type="button"
                      onClick={copySecret}
                      className="mfa-enroll-copy-button"
                    >
                      <Copy className="h-4 w-4" />
                      {copiedSecret ? "Setup key copied" : "Copy setup key"}
                    </button>
                    {copiedSecret && (
                      <span role="status" className="mfa-enroll-copy-status">
                        Copied to clipboard.
                      </span>
                    )}
                  </section>
                </div>

                <form onSubmit={handleVerify} className="mfa-enroll-verify-form">
                  <div className="mfa-enroll-confirm-heading">
                    <span>02</span>
                    <div>
                      <h2>Confirm your authenticator</h2>
                      <p>Enter the current six-digit code to finish setup.</p>
                    </div>
                  </div>
                  <div className="mfa-enroll-code-field">
                    <label
                      htmlFor="totp-enroll-code"
                    >
                      AUTHENTICATOR CODE
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#F8FAFC]/45" />
                      <input
                        id="totp-enroll-code"
                        type="text"
                        aria-describedby="totp-code-help"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        autoComplete="one-time-code"
                        value={code}
                        onChange={(e) =>
                          setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        className="mfa-enroll-code-input"
                      />
                    </div>
                    <p id="totp-code-help">
                      Codes refresh every 30 seconds.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={verifying || !factorId || code.length !== 6}
                    className="mfa-enroll-primary"
                  >
                    {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Verify and activate</span>
                  </button>
                </form>

                {isCustomer && (
                  <button
                    type="button"
                    onClick={() => router.push("/customer")}
                    className="mfa-enroll-customer-return"
                  >
                    Return to Customer Portal
                  </button>
                )}
              </>
            ) : (
              <div className="mfa-enroll-error-state" role="alert">
                <span className="mfa-enroll-error-icon">
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div>
                  <h2>Setup couldn’t start</h2>
                  <p>
                    {error ??
                      "We couldn’t prepare your authenticator setup. Please try again."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={retrySetup}
                  className="mfa-enroll-retry"
                >
                  Try setup again
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default function MfaEnrollPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <MfaEnrollContent />
    </Suspense>
  );
}
