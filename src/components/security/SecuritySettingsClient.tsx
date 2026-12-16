"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";

interface SecuritySettingsState {
  profile: {
    email: string;
    full_name: string;
    account_status: string;
    mfa_enabled: boolean;
    mfa_enrolled_at: string | null;
  };
  role: string;
  aal: string;
  isStaff: boolean;
  hasFinancePasskey: boolean;
  financePasskeys: Array<{
    id: string;
    display_name: string;
    created_at: string;
    last_used_at: string | null;
  }>;
  factors: Array<{ id: string; friendly_name?: string; status: string; created_at: string }>;
  sessions: Array<{
    id: string;
    portal: string;
    device_info: string;
    ip_address: string | null;
    aal_level: string;
    last_active_at: string;
    expires_at: string;
  }>;
  mfaEvents: Array<{
    id: string;
    event_type: string;
    aal_level: string | null;
    ip_address: string | null;
    created_at: string;
  }>;
  remainingRecoveryCodes: number;
}

export function SecuritySettingsClient() {
  const router = useRouter();
  const [data, setData] = useState<SecuritySettingsState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/settings/security");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load security settings.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error loading security settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(payload: Record<string, unknown>, successText: string) {
    setError(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/settings/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Action failed.");
        setBusy(false);
        return;
      }
      if (json.recoveryCodes) {
        setNewRecoveryCodes(json.recoveryCodes);
      }
      if (json.signedOut) {
        router.push("/");
        router.refresh();
        return;
      }
      setStatusMsg(successText);
      await load();
    } catch {
      setError("Network error executing security action.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="account-security-loading" role="status">
        <Loader2 className="h-5 w-5 animate-spin text-[#22D3EE]" />
        Loading account security configuration...
      </div>
    );
  }

  if (!data) {
    return (
      <div
        className="account-security-alert account-security-alert-error"
        role="alert"
      >
        <AlertTriangle className="h-4 w-4 shrink-0" />
        {error ?? "Unable to load security settings."}
      </div>
    );
  }

  const verifiedFactors = data.factors.filter(
    (factor) => factor.status === "verified"
  ).length;
  const canManageMfa =
    data.role === "CUSTOMER" || data.role === "SUPER_ADMIN";
  const isEmployee = data.isStaff && data.role !== "SUPER_ADMIN";
  const isFinance = data.role === "FINANCE";

  return (
    <div className="account-security space-y-8">
      {error && (
        <div
          className="account-security-alert account-security-alert-error"
          role="alert"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && (
        <div
          className="account-security-alert account-security-alert-success"
          role="status"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {newRecoveryCodes && (
        <section className="account-security-recovery">
          <div className="account-security-recovery-heading">
            <div>
              <p className="account-security-eyebrow">SAVE THESE NOW</p>
              <h2>New single-use recovery codes</h2>
            </div>
            <KeyRound className="h-5 w-5" />
          </div>
          <p>
            Previous unused codes are invalidated. Store these somewhere safe;
            each code can only be used once.
          </p>
          <div className="account-security-recovery-grid">
            {newRecoveryCodes.map((c) => (
              <code key={c}>
                {c}
              </code>
            ))}
          </div>
        </section>
      )}

      <section className="account-security-overview">
        <div className="account-security-overview-heading">
          <div>
            <p className="account-security-eyebrow">ACCOUNT PROTECTION</p>
            <h2>Security at a glance</h2>
            <p>
              {isFinance
                ? "Review your Finance passkeys and active device sessions."
                : isEmployee
                ? "Review employee access and active device sessions."
                : "Review your sign-in protection and active device access."}
            </p>
          </div>
          <span
            className="account-security-protection-badge"
            data-state={
              (isFinance && data.hasFinancePasskey) ||
              (!isFinance && (isEmployee || verifiedFactors > 0))
                ? "secure"
                : "attention"
            }
          >
            <ShieldCheck className="h-4 w-4" />
            {isFinance
              ? data.hasFinancePasskey
                ? "Passkey protected"
                : "Passkey setup required"
              : isEmployee
              ? "Role-protected"
              : verifiedFactors > 0
                ? "Protected"
                : "Action needed"}
          </span>
        </div>
        <div className="account-security-metrics">
          {isEmployee ? (
            <>
              <div className="account-security-metric" data-state="secure">
                <span>Employee sign-in</span>
                <strong>Invitation-only</strong>
              </div>
              <div className="account-security-metric" data-state="secure">
                <span>{isFinance ? "Finance passkey" : "TOTP codes"}</span>
                <strong>
                  {isFinance
                    ? data.hasFinancePasskey
                      ? `${data.financePasskeys.length} registered`
                      : "Setup required"
                    : "Not required"}
                </strong>
              </div>
            </>
          ) : (
            <>
              <div
                className="account-security-metric"
                data-state={verifiedFactors > 0 ? "secure" : "attention"}
              >
                <span>Verified authenticators</span>
                <strong>{verifiedFactors}</strong>
              </div>
              <div className="account-security-metric">
                <span>Recovery codes left</span>
                <strong>{data.remainingRecoveryCodes}</strong>
              </div>
            </>
          )}
          <div className="account-security-metric">
            <span>Active sessions</span>
            <strong>{data.sessions.length}</strong>
          </div>
        </div>
      </section>

      {canManageMfa ? (
        <section className="account-security-card">
        <div className="account-security-card-heading">
          <div className="account-security-section-title">
            <span className="account-security-section-icon">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2>Two-step verification</h2>
              <p>TOTP authenticator protection for your account.</p>
            </div>
          </div>
          <span
            className="account-security-status"
            data-state={verifiedFactors > 0 ? "secure" : "attention"}
          >
            {verifiedFactors > 0 ? "Enabled" : "Not enabled"}
          </span>
        </div>

        <p className="account-security-description">
              {data.role === "SUPER_ADMIN"
                ? "Mandatory for Super Admin accounts. Only the authorized Super Admin can manage this factor."
                : "Optional second-factor protection for your customer account."}
        </p>

        <div className="account-security-actions">
            <Link
              href={`/auth/mfa/enroll?portal=${data.role === "CUSTOMER" ? "CUSTOMER" : "SUPER_ADMIN"}`}
              className="account-security-action account-security-action-primary"
            >
              {data.factors.some((f) => f.status === "verified")
                ? "Enroll Additional TOTP Device"
                : "Enable Two-Step Verification"}
            </Link>
            <button
              type="button"
              disabled={busy}
              aria-busy={busy}
              onClick={() =>
                runAction(
                  { action: "regenerate_recovery_codes" },
                  "Generated fresh single-use recovery codes."
                )
              }
              className="account-security-action account-security-action-secondary"
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {busy
                ? "Updating codes..."
                : `Regenerate recovery codes (${data.remainingRecoveryCodes} left)`}
            </button>
        </div>

        <div className="account-security-factor-list">
          {data.factors.length === 0 ? (
            <p className="account-security-empty">
              No authenticator factors enrolled yet.
            </p>
          ) : (
            data.factors.map((f) => (
              <div
                key={f.id}
                className="account-security-factor-row"
              >
                <span className="account-security-factor-icon">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div className="account-security-factor-details">
                  <p>
                      {f.friendly_name || "TOTP Authenticator"}
                  </p>
                  <small>
                    Added {new Date(f.created_at).toLocaleDateString()}
                  </small>
                </div>
                <span
                  className="account-security-status"
                  data-state={f.status === "verified" ? "secure" : "attention"}
                >
                  {f.status}
                </span>
                {data.role === "CUSTOMER" && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        { action: "unenroll_factor", factorId: f.id },
                        "Authenticator factor removed."
                      )
                    }
                    className="account-security-action account-security-action-danger"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))
          )}
        </div>
        </section>
      ) : (
        <section className="account-security-card">
          <div className="account-security-card-heading">
            <div className="account-security-section-title">
              <span className="account-security-section-icon">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div>
                <h2>{isFinance ? "Finance passkeys" : "Employee sign-in"}</h2>
                <p>
                  {isFinance
                    ? "Use a passkey for Finance sign-in. Your device handles its own PIN or biometrics."
                    : "Access is tied to your approved staff role."}
                </p>
              </div>
            </div>
            <span
              className="account-security-status"
              data-state={isFinance && !data.hasFinancePasskey ? "attention" : "secure"}
            >
              {isFinance
                ? data.hasFinancePasskey
                  ? "Passkey active"
                  : "Setup required"
                : "TOTP not required"}
            </span>
          </div>
          <p className="account-security-description">
            {isFinance
              ? "Finance accounts must verify a passkey before accessing financial tools. Lost passkeys can be reset by a Super Admin."
              : "Employee accounts sign in with their approved account and do not need authenticator or recovery codes."}
          </p>
          {isFinance && (
            <div className="account-security-actions">
              <Link
                href="/auth/passkey/enroll?portal=FINANCE"
                className="account-security-action account-security-action-primary"
              >
                {data.hasFinancePasskey ? "Add another passkey" : "Set up passkey"}
              </Link>
            </div>
          )}
          {isFinance && data.financePasskeys.length > 0 && (
            <div className="account-security-factor-list">
              {data.financePasskeys.map((passkey) => (
                <div key={passkey.id} className="account-security-factor-row">
                  <span className="account-security-factor-icon">
                    <KeyRound className="h-4 w-4" />
                  </span>
                  <div className="account-security-factor-details">
                    <p>{passkey.display_name}</p>
                    <small>
                      Added {new Date(passkey.created_at).toLocaleDateString()}
                      {passkey.last_used_at
                        ? ` · Last used ${new Date(passkey.last_used_at).toLocaleDateString()}`
                        : ""}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="account-security-card">
        <div className="account-security-card-heading">
          <div className="account-security-section-title">
            <span className="account-security-section-icon account-security-section-icon-devices">
              <Laptop className="h-5 w-5" />
            </span>
            <div>
              <h2>Active sessions &amp; devices</h2>
              <p>Review devices and revoke access you no longer recognize.</p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            aria-busy={busy}
            onClick={() =>
              runAction(
                { action: "logout_all_devices" },
                "Signed out from all devices."
              )
            }
            className="account-security-action account-security-action-danger"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogOut className="h-4 w-4" />
            )}
            {busy ? "Updating sessions..." : "Sign out all devices"}
          </button>
        </div>

        <div className="account-security-session-list">
          {data.sessions.map((s) => (
            <div
              key={s.id}
              className="account-security-session-row"
            >
              <span className="account-security-session-icon">
                <Laptop className="h-4 w-4" />
              </span>
              <div className="account-security-session-details">
                <div className="account-security-session-heading">
                  <p>{s.portal} portal</p>
                  <span className="account-security-session-aal">
                    {s.aal_level}
                  </span>
                </div>
                <p className="account-security-session-device" title={s.device_info}>
                  {s.device_info}
                </p>
                <div className="account-security-session-meta">
                  <span>IP {s.ip_address ?? "Unavailable"}</span>
                  <span>
                    Last active {new Date(s.last_active_at).toLocaleString()}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                aria-label={`Revoke ${s.portal} session`}
                onClick={() =>
                  runAction(
                    { action: "revoke_session", sessionId: s.id },
                    "Session revoked."
                  )
                }
                className="account-security-action account-security-action-danger"
              >
                Revoke
              </button>
            </div>
          ))}
          {data.sessions.length === 0 && (
            <p className="account-security-empty">
              No tracked active sessions.
            </p>
          )}
        </div>
      </section>

      <section className="account-security-card">
        <div className="account-security-card-heading">
          <div>
            <p className="account-security-eyebrow">AUDIT TRAIL</p>
            <h2>Recent security activity</h2>
          </div>
          <span className="account-security-activity-count">
            {data.mfaEvents.length} recent events
          </span>
        </div>
        <div className="account-security-activity-list">
          {data.mfaEvents.map((ev) => (
            <div
              key={ev.id}
              className="account-security-activity-row"
            >
              <span className="account-security-activity-marker" />
              <div className="account-security-activity-details">
                <p>{ev.event_type.replaceAll("_", " ")}</p>
                <small>
                  {ev.aal_level ? `${ev.aal_level.toUpperCase()} · ` : ""}
                  IP {ev.ip_address ?? "Unavailable"}
                </small>
              </div>
              <time dateTime={ev.created_at}>
                {new Date(ev.created_at).toLocaleString()}
              </time>
            </div>
          ))}
          {data.mfaEvents.length === 0 && (
            <p className="account-security-empty">
              No recent security events to display.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
