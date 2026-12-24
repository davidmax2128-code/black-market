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
import { ROLE_TO_DEFAULT_PORTAL } from "@/lib/auth/constants";
import type { StaffRole } from "@/lib/types/auth";

interface InviteSummary {
  fullName: string;
  email: string;
  assignedRole: StaffRole;
  department: string;
  jobTitle: string;
  expiresAt: string;
}

function InviteAcceptanceContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token") ?? "";
  const missingToken = !token;
  const urlError = searchParams.get("error");
  const urlErrorDescription = searchParams.get("error_description");

  const [checking, setChecking] = useState(true);
  const [invite, setInvite] = useState<InviteSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  function getRedemptionError(code: string | null, description: string | null) {
    switch (code) {
      case "EMAIL_IDENTITY_MISMATCH":
        return "The signed-in Google account does not match the email address on this invitation. Sign out or choose the invited account when Google asks you to select an account.";
      case "EMAIL_NOT_VERIFIED":
        return "The selected Google identity does not have a verified email address.";
      case "INVITATION_REUSED":
        return "This invitation has already been used. If you have not reached your portal, sign in with the invited account or ask a Super Admin to send a replacement link.";
      case "INVITATION_REVOKED":
        return "This invitation is no longer active. Ask a Super Admin to send a replacement link.";
      case "INVITATION_EXPIRED":
        return "This invitation has expired. Ask an administrator to issue a new one.";
      case "INVITATION_REDEMPTION_FAILED":
        return "The invitation is still active, but sign-in could not finish. Try again with the invited account. If it keeps failing, ask a Super Admin to send a replacement link.";
      default:
        return description ?? "The invitation could not be redeemed.";
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setError(
          "Open the complete single-use invitation link sent to your email, or ask your Black Market administrator to resend it."
        );
        setChecking(false);
        return;
      }

      try {
        const res = await fetch(
          `/api/auth/invite?token=${encodeURIComponent(token)}`
        );
        const data = await res.json();
        if (!active) return;

        if (urlError) {
          setError(getRedemptionError(urlError, urlErrorDescription));
        }

        if (!res.ok || !data.valid) {
          if (!urlError) {
            setError(data.error ?? "Invalid or expired staff invitation.");
          }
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
  }, [token, urlError, urlErrorDescription]);

  async function handleAcceptWithGoogle() {
    if (!invite) return;
    setError(null);
    setGoogleLoading(true);
    const portal = ROLE_TO_DEFAULT_PORTAL[invite.assignedRole];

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
    <main className="staff-invite-page">
      <div className="staff-invite-card">
        <header className="staff-invite-header">
          <Link
            href="/"
            className="staff-invite-brand"
          >
            <span className="staff-invite-brand-icon">
              <Building2 className="h-4 w-4" />
            </span>
            <span>Black Market</span>
          </Link>
          <span className="staff-invite-badge">
            <Lock className="h-3.5 w-3.5" />
            STAFF INVITATION
          </span>
        </header>

        {checking ? (
          <div className="staff-invite-loading" role="status" aria-live="polite">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span>Verifying cryptographic invitation token...</span>
          </div>
        ) : error ? (
          <div className="staff-invite-error-content">
            <div className="staff-invite-error" role="alert">
              <span className="staff-invite-error-icon">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <h1>
                  {missingToken
                    ? "This invitation link is incomplete"
                    : "Invitation cannot be verified"}
                </h1>
                <p>{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="staff-invite-home-button"
            >
              Return to Black Market Home
            </button>
            {invite && (
              <button
                type="button"
                onClick={handleAcceptWithGoogle}
                disabled={googleLoading}
                className="staff-invite-accept"
              >
                {googleLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Try Again with the Invited Google Account</span>
              </button>
            )}
          </div>
        ) : invite ? (
          <div className="staff-invite-content">
            <div className="staff-invite-intro">
              <h1 className="staff-invite-title">
                Welcome, {invite.fullName}
              </h1>
              <p>
                Verify with the email address attached to this invitation.
                Your assigned portal access is fixed.
              </p>
            </div>

            <div className="staff-invite-details">
              <div className="staff-invite-detail-row">
                <span>Invited email</span>
                <strong>{invite.email}</strong>
              </div>
              <div className="staff-invite-detail-row">
                <span>Assigned role · locked</span>
                <strong>
                  {invite.assignedRole}
                </strong>
              </div>
              <div className="staff-invite-detail-row">
                <span>Department</span>
                <strong>{invite.department}</strong>
              </div>
              <div className="staff-invite-detail-row">
                <span>Expires</span>
                <strong>
                  {new Date(invite.expiresAt).toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="staff-invite-note">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                You must authenticate using the exact email address{" "}
                <strong>{invite.email}</strong>.
                {invite.assignedRole === "SUPER_ADMIN"
                  ? " Super Admin accounts require TOTP setup and verification."
                  : " Your employee account activates when you sign in with this invitation; no separate account-activation approval is required."}
              </span>
            </div>

            <button
              type="button"
              onClick={handleAcceptWithGoogle}
              disabled={googleLoading}
              className="staff-invite-accept"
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
    <Suspense
      fallback={
        <main className="staff-invite-page">
          <div className="staff-invite-card">
            <div
              className="staff-invite-loading"
              role="status"
              aria-live="polite"
            >
              <Loader2 className="h-6 w-6 animate-spin" />
              <span>Loading your secure invitation...</span>
            </div>
          </div>
        </main>
      }
    >
      <InviteAcceptanceContent />
    </Suspense>
  );
}
