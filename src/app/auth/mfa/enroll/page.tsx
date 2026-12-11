"use client";

import React, { Suspense, useEffect, useState } from "react";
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
  const portalParam = searchParams.get("portal") ?? "ADMIN";
  const isCustomer = portalParam === "CUSTOMER";

  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [redirectTo, setRedirectTo] = useState<string>("/");

  useEffect(() => {
    let active = true;
    async function startEnrollment() {
      try {
        const res = await fetch("/api/auth/mfa/enroll", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "start" }),
        });
        const data = await res.json();
        if (!active) return;

        if (!res.ok) {
          setError(data.error ?? "Could not start MFA enrollment.");
          setLoading(false);
          return;
        }
        setFactorId(data.factorId);
        setQrCodeDataUrl(data.qrCodeDataUrl);
        setSecret(data.secret);
        setLoading(false);
      } catch {
        if (active) {
          setError("Failed to communicate with MFA enrollment service.");
          setLoading(false);
        }
      }
    }
    startEnrollment();
    return () => {
      active = false;
    };
  }, []);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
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
    await navigator.clipboard.writeText(secret);
    setCopiedSecret(true);
    setTimeout(() => setCopiedSecret(false), 2000);
  }

  return (
    <main className="nexora-grid-bg min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl nexora-card rounded-2xl p-8 border-[#22D3EE]/35">
        <div className="flex items-center justify-between mb-6">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            NEXORA
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1677FF]/15 border border-[#1677FF]/40 px-3 py-1 text-[11px] font-semibold text-[#F8FAFC]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#22D3EE]" />
            {isCustomer ? "OPTIONAL MFA SETUP" : "MANDATORY STAFF MFA"}
          </span>
        </div>

        {recoveryCodes ? (
          <div className="space-y-6">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h1 className="text-lg font-bold text-[#F8FAFC]">
                  Two-Step Verification Activated (AAL2)
                </h1>
                <p className="mt-1 text-sm text-[#F8FAFC]/75">
                  Save these single-use recovery codes in a secure password
                  manager. They are shown only once and hashed on the server.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-white/15 bg-[#070B14] p-4 font-mono text-sm text-[#22D3EE]">
              {recoveryCodes.map((rc) => (
                <div
                  key={rc}
                  className="rounded-lg border border-white/10 bg-[#0B1120] px-3 py-2 text-center"
                >
                  {rc}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                router.push(redirectTo);
                router.refresh();
              }}
              className="w-full rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC]"
            >
              I Have Saved My Recovery Codes — Enter Portal
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-[#F8FAFC]">
                Two-Step Verification Setup
              </h1>
              <p className="mt-1 text-sm text-[#F8FAFC]/70">
                Scan this QR code with Google Authenticator, Microsoft
                Authenticator, or another compatible TOTP application.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {loading ? (
              <div className="py-10 flex flex-col items-center gap-3 text-sm text-[#F8FAFC]/70">
                <Loader2 className="h-6 w-6 animate-spin text-[#22D3EE]" />
                <span>Generating TOTP authenticator secret...</span>
              </div>
            ) : (
              <>
                <div className="grid gap-6 sm:grid-cols-2 items-center rounded-xl border border-white/10 bg-[#070B14] p-5">
                  <div className="flex justify-center">
                    {qrCodeDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={qrCodeDataUrl}
                        alt="TOTP Authenticator Enrollment QR Code"
                        className="h-48 w-48 rounded-xl border border-white/15 bg-[#F8FAFC] p-2"
                      />
                    )}
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/60">
                      Manual Setup Secret
                    </p>
                    <div className="rounded-lg border border-white/15 bg-[#0B1120] p-3 font-mono text-xs break-all text-[#22D3EE]">
                      {secret}
                    </div>
                    <button
                      type="button"
                      onClick={copySecret}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]/80 hover:text-[#22D3EE]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedSecret ? "Secret copied" : "Copy setup key"}
                    </button>
                  </div>
                </div>

                <form onSubmit={handleVerify} className="space-y-4">
                  <div>
                    <label
                      htmlFor="totp-enroll-code"
                      className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5"
                    >
                      Six-Digit Verification Code
                    </label>
                    <div className="relative">
                      <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#F8FAFC]/45" />
                      <input
                        id="totp-enroll-code"
                        type="text"
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        required
                        autoComplete="one-time-code"
                        value={code}
                        onChange={(e) =>
                          setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="000000"
                        className="w-full rounded-xl border border-white/15 bg-[#070B14] pl-10 pr-4 py-3 font-mono text-lg tracking-[0.35em] text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={verifying || code.length !== 6}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC] disabled:opacity-60"
                  >
                    {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Verify &amp; Activate Two-Step Verification</span>
                  </button>
                </form>

                {isCustomer && (
                  <button
                    type="button"
                    onClick={() => router.push("/customer")}
                    className="w-full text-center text-xs text-[#F8FAFC]/60 hover:text-[#F8FAFC]"
                  >
                    Return to Customer Portal
                  </button>
                )}
              </>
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
