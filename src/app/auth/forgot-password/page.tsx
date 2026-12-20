"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mail,
} from "lucide-react";

function ForgotPasswordContent() {
  const searchParams = useSearchParams();
  const portal = (searchParams.get("portal") ?? "CUSTOMER").toUpperCase();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const loginBackPath =
    portal === "SUPER_ADMIN"
      ? "/super-admin/login"
      : portal === "ADMIN"
        ? "/admin/login"
        : portal === "FINANCE"
          ? "/finance/login"
        : portal === "WORKER"
          ? "/worker/login"
          : "/customer/login";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSentMessage(null);
    setLoading(true);

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, portal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to process password recovery.");
        setLoading(false);
        return;
      }
      setSentMessage(data.message);
      setLoading(false);
    } catch {
      setError("Network error requesting password recovery.");
      setLoading(false);
    }
  }

  return (
    <main className="nexora-grid-bg min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md nexora-card rounded-2xl p-8 border-[#1677FF]/35">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
          Black Market
        </p>
        <h1 className="mt-2 text-2xl font-bold text-[#F8FAFC]">
          Verified Account Recovery
        </h1>
        <p className="mt-1.5 text-sm text-[#F8FAFC]/70">
          Enter your verified account email. Active accounts will receive a
          secure password recovery link. Employee accounts do not require TOTP;
          Super Admin accounts still require authenticator verification.
        </p>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {sentMessage && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{sentMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              Verified Email Address
            </label>
            <div className="relative">
              <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#F8FAFC]/45" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="nexora-input w-full rounded-xl pl-10 pr-4 py-3 text-sm text-[#F8FAFC]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC] disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Send Verified Recovery Link</span>
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-white/10">
          <Link
            href={loginBackPath}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22D3EE] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Portal Sign-In
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
