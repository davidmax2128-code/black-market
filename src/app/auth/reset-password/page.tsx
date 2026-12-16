"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
        setLoading(false);
        return;
      }

      await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allDevices: true }),
      });

      const portal = new URLSearchParams(window.location.search)
        .get("portal")
        ?.toUpperCase();
      const loginPath =
        portal === "SUPER_ADMIN"
          ? "/super-admin/login"
          : portal === "ADMIN"
            ? "/admin/login"
            : portal === "FINANCE"
              ? "/finance/login"
              : portal === "WORKER"
                ? "/worker/login"
                : "/customer/login";
      router.push(`${loginPath}?reason=password_updated`);
    } catch {
      setError("Unable to update password. Request a fresh recovery link.");
      setLoading(false);
    }
  }

  return (
    <main className="nexora-grid-bg min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md nexora-card rounded-2xl p-8 border-[#1677FF]/35">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            Black Market
          </span>
          <ShieldCheck className="h-5 w-5 text-[#22D3EE]" />
        </div>

        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Set New Account Password
        </h1>
        <p className="mt-1.5 text-sm text-[#F8FAFC]/70">
          Updating your password automatically revokes all active sessions across
          devices.
        </p>

        {error && (
          <div className="mt-5 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleReset} className="mt-6 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              New Password (10+ characters)
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={10}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#070B14] px-4 py-3 pr-10 text-sm text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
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

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75 mb-1.5">
              Confirm New Password
            </label>
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={10}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-4 py-3 text-sm text-[#F8FAFC] focus:border-[#22D3EE] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC]"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Update Password &amp; Revoke Sessions</span>
          </button>
        </form>
      </div>
    </main>
  );
}
