"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  Loader2,
  Lock,
  ShieldCheck,
} from "lucide-react";

interface InviteSummary {
  fullName: string;
  email: string;
  assignedRole: "ADMIN" | "FINANCE" | "HR" | "WORKER" | "SUPER_ADMIN";
  department: string;
  jobTitle: string;
  expiresAt: string;
}

function InviteAcceptanceContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") ?? "";
  const urlError = searchParams.get("error");

  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<InviteSummary | null>(null);
  const [error, setError] = useState<string | null>(
    urlError
      ? "Signed-in identity did not match this invitation or invitation could not be redeemed."
      : null
  );
  const [googleLoading, setGoogleLoading] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setError("Missing invitation token.");
        setChecking(false);
        return;
      }

      try {
        const res = await fetch(
          `/api/auth/invite?token=${encodeURIComponent(token)}`
        );
        const data = await res.json();
        if (!active) return;

        if (!res.ok || !data.valid) {
          setError(data.error ?? "Invalid or expired staff invitation.");
        } else {
          setInvite(data.invitation);
        }
      } catch {
        if (active) setError("Unable to verify invitation token.");
      } finally {
        if (active) setChecking(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [token]);

  async function handleAcceptWithGoogle() {
    if (!invite) return;
    setError(null);
    setGoogleLoading(true);
    const portal =
      invite.assignedRole === "SUPER_ADMIN" || invite.assignedRole === "ADMIN"
        ? "ADMIN"
        : invite.assignedRole;

    try {
      const res = await fetch("/api/auth/oauth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal,
          inviteToken: token,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setError(data.error ?? "Unable to launch Google verification.");
        setGoogleLoading(false);
        return;
      }
      window.location.href = data.url;
    } catch {
      setError("Network error connecting to Google authentication.");
      setGoogleLoading(false);
    }
  }

  return (
    <main className="nexora-grid-bg min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg nexora-card rounded-2xl p-8 border-[#8B5CF6]/40">
        <div className="flex items-center justify-between mb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[#22D3EE]"
          >
            <Building2 className="h-4 w-4" />
            NEXORA
          </Link>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#8B5CF6]/15 border border-[#8B5CF6]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#8B5CF6]">
            <Lock className="h-3 w-3" />
            STAFF INVITATION
          </span>
        </div>

        {checking ? (
          <div className="py-10 flex flex-col items-center gap-3 text-sm text-[#F8FAFC]/70">
            <Loader2 className="h-6 w-6 animate-spin text-[#22D3EE]" />
            <span>Verifying cryptographic invitation token...</span>
          </div>
        ) : error ? (
          <div className="space-y-5">
            <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Invitation Cannot Be Redeemed</p>
                <p className="mt-1 text-red-200/80">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="w-full rounded-xl border border-white/15 bg-[#0B1120] hover:bg-white/10 px-4 py-2.5 text-sm font-semibold text-[#F8FAFC]"
            >
              Return to NEXORA Home
            </button>
          </div>
        ) : invite ? (
          <div className="space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-[#F8FAFC]">
                Welcome, {invite.fullName}
              </h1>
              <p className="mt-1 text-sm text-[#F8FAFC]/70">
                Verify your invited identity to activate your authorized staff
                portal and enroll mandatory two-step verification.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#070B14] p-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-[#F8FAFC]/60">Invited Email</span>
                <span className="font-mono text-[#22D3EE]">{invite.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#F8FAFC]/60">Assigned Role (Locked)</span>
                <span className="font-semibold text-[#8B5CF6]">
                  {invite.assignedRole}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#F8FAFC]/60">Department</span>
                <span>{invite.department}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#F8FAFC]/60">Expires</span>
                <span className="text-xs text-[#F8FAFC]/75">
                  {new Date(invite.expiresAt).toLocaleString()}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[#22D3EE]/30 bg-[#22D3EE]/10 px-4 py-3 text-xs text-[#F8FAFC]/85 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-[#22D3EE] shrink-0 mt-0.5" />
              <span>
                You must authenticate using the exact email address{" "}
                <strong className="text-[#22D3EE]">{invite.email}</strong>.
                TOTP authenticator setup is mandatory on first sign-in.
              </span>
            </div>

            <button
              type="button"
              onClick={handleAcceptWithGoogle}
              disabled={googleLoading}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-3 text-sm font-semibold text-[#F8FAFC]"
            >
              {googleLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Verify Invited Google Identity</span>
            </button>
          </div>
        ) : null}
      </div>
    </main>
  );
}

export default function InvitePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070B14]" />}>
      <InviteAcceptanceContent />
    </Suspense>
  );
}
