"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  KeyRound,
  Loader2,
  LogOut,
  ShieldCheck,
} from "lucide-react";

function MfaVerifyContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? undefined;

  const [mode, setMode] = useState<"totp" | "recovery_code">("totp");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          code: code.trim(),
          next: nextPath,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.code === "MFA_ENROLLMENT_REQUIRED") {
          router.push("/auth/mfa/enroll");
          return;
        }
        setError(data.error ?? "Verification failed.");
        setLoading(false);
        return;
      }

      router.push(data.redirectTo ?? "/");
      router.refresh();
    } catch {
      setError("Network error while verifying two-step code.");
      setLoading(false);
    }
  }

  async function handleSignOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <main className="nexora-grid-bg min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md nexora-card rounded-2xl p-8 border-[#1677FF]/40">
        <div className="flex items-center justify-between mb-6">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            NEXORA
          </span>
          <ShieldCheck className="h-5 w-5 text-[#22D3EE]" />
        </div>

        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Two-Step Verification
        </h1>
        <p className="mt-1.5 text-sm text-[#F8FAFC]/70">
          {mode === "totp"
            ? "Enter the six-digit code from your authenticator application."
            : "Enter one of your single-use recovery codes to re-enroll MFA."}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="mfa-code-input"
              className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5"
            >
              {mode === "totp" ? "Authenticator Code" : "Recovery Code"}
            </label>
            <div className="relative">
              <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#F8FAFC]/45" />
              <input
                id="mfa-code-input"
                type="text"
                required
                autoFocus
                autoComplete="one-time-code"
                inputMode={mode === "totp" ? "numeric" : "text"}
                maxLength={mode === "totp" ? 6 : 20}
                value={code}
                onChange={(e) => {
                  const val =
                    mode === "totp"
                      ? e.target.value.replace(/\D/g, "").slice(0, 6)
                      : e.target.value.toUpperCase();
                  setCode(val);
                }}
                placeholder={mode === "totp" ? "000000" : "XXXX-XXXX-XXXX"}
                className="w-full rounded-xl border border-white/15 bg-[#070B14] pl-10 pr-4 py-3 font-mono text-lg tracking-[0.25em] text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || (mode === "totp" && code.length !== 6)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Verify &amp; Continue</span>
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-white/10 flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() => {
              setMode((prev) => (prev === "totp" ? "recovery_code" : "totp"));
              setCode("");
              setError(null);
            }}
            className="text-[#22D3EE] hover:underline font-medium"
          >
            {mode === "totp"
              ? "Use a recovery code instead"
              : "Use authenticator app code"}
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 text-[#F8FAFC]/60 hover:text-red-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </div>
    </main>
  );
}

export default function MfaVerifyPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <MfaVerifyContent />
    </Suspense>
  );
}
