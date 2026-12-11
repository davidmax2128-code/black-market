"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from "lucide-react";

export default function CustomerRegisterPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleGoogleSignup() {
    setError(null);
    setGoogleLoading(true);
    try {
      const res = await fetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portal: "CUSTOMER", next: "/customer" }),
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
        body: JSON.stringify({ fullName, companyName, email, password }),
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

      router.push(data.redirectTo ?? "/customer");
      router.refresh();
    } catch {
      setError("Unable to reach registration service.");
      setLoading(false);
    }
  }

  return (
    <main className="nexora-grid-bg min-h-screen flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-md nexora-card rounded-2xl p-8 border-[#1677FF]/35">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[#22D3EE]"
          >
            <Building2 className="h-4 w-4" />
            NEXORA
          </Link>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8B5CF6]">
            <ShieldCheck className="h-3.5 w-3.5" />
            CLIENT PORTAL
          </span>
        </div>

        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Create Customer Account
        </h1>
        <p className="mt-1.5 text-sm text-[#F8FAFC]/70">
          Your Orders, Projects and Digital Products.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{successMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignup}
          disabled={googleLoading || loading}
          className="mt-6 w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-[#0B1120] hover:bg-white/10 px-4 py-3 text-sm font-semibold text-[#F8FAFC]"
        >
          {googleLoading && <Loader2 className="h-4 w-4 animate-spin text-[#22D3EE]" />}
          <span>Continue with Google</span>
        </button>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs uppercase tracking-wider text-[#F8FAFC]/50">
            Or register with email
          </span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              Full Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Mercer"
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-4 py-2.5 text-sm text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              Company (Optional)
            </label>
            <input
              type="text"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Acme Studio"
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-4 py-2.5 text-sm text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              Email Address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="alex@company.com"
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-4 py-2.5 text-sm text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              Password (10+ characters)
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-xl border border-white/15 bg-[#070B14] px-4 py-2.5 pr-10 text-sm text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#F8FAFC]/50 hover:text-[#F8FAFC]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC]"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Create Customer Account</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#F8FAFC]/70">
          Already have an account?{" "}
          <Link href="/customer/login" className="text-[#22D3EE] font-semibold hover:underline">
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
