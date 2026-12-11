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
      <div className="py-16 flex items-center justify-center gap-3 text-sm text-[#F8FAFC]/70">
        <Loader2 className="h-5 w-5 animate-spin text-[#22D3EE]" />
        Loading account security configuration...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="nexora-card rounded-2xl p-6 text-sm text-red-200 border-red-500/40">
        {error ?? "Unable to load security settings."}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {statusMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{statusMsg}</span>
        </div>
      )}

      {newRecoveryCodes && (
        <div className="nexora-card rounded-2xl p-6 border-[#22D3EE]/50 space-y-4">
          <h2 className="text-lg font-bold text-[#F8FAFC]">
            New Single-Use Recovery Codes (Save Now)
          </h2>
          <p className="text-sm text-[#F8FAFC]/70">
            Previous unused recovery codes have been invalidated. Each code can
            only be used once.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono text-xs text-[#22D3EE]">
            {newRecoveryCodes.map((c) => (
              <div
                key={c}
                className="rounded-lg border border-white/15 bg-[#070B14] px-3 py-2 text-center"
              >
                {c}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MFA Status & Factor Management */}
      <section className="nexora-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#22D3EE]" />
              Two-Step Verification (TOTP Authenticator)
            </h2>
            <p className="text-sm text-[#F8FAFC]/70 mt-1">
              {data.isStaff
                ? "Mandatory for all NEXORA staff. Only Super Admin may initiate an authorized employee MFA reset."
                : "Optional second-factor protection for your customer account."}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href={`/auth/mfa/enroll?portal=${data.role === "CUSTOMER" ? "CUSTOMER" : "ADMIN"}`}
              className="rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-2 text-xs font-semibold text-[#F8FAFC]"
            >
              {data.factors.some((f) => f.status === "verified")
                ? "Enroll Additional TOTP Device"
                : "Enable Two-Step Verification"}
            </Link>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAction(
                  { action: "regenerate_recovery_codes" },
                  "Generated fresh single-use recovery codes."
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#070B14] hover:border-[#22D3EE] px-4 py-2 text-xs font-semibold text-[#F8FAFC]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Regenerate Recovery Codes ({data.remainingRecoveryCodes} left)
            </button>
          </div>
        </div>

        <div className="space-y-2">
          {data.factors.length === 0 ? (
            <p className="text-sm text-[#F8FAFC]/55">
              No authenticator factors enrolled yet.
            </p>
          ) : (
            data.factors.map((f) => (
              <div
                key={f.id}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-[#070B14] px-4 py-3 text-sm"
              >
                <div className="flex items-center gap-3">
                  <KeyRound className="h-4 w-4 text-[#22D3EE]" />
                  <div>
                    <p className="font-medium text-[#F8FAFC]">
                      {f.friendly_name || "TOTP Authenticator"}
                    </p>
                    <p className="text-xs text-[#F8FAFC]/55">
                      Status: {f.status} · Added{" "}
                      {new Date(f.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                {!data.isStaff && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        { action: "unenroll_factor", factorId: f.id },
                        "Authenticator factor removed."
                      )
                    }
                    className="text-xs font-semibold text-red-300 hover:underline"
                  >
                    Remove
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Active Sessions */}
      <section className="nexora-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
              <Laptop className="h-5 w-5 text-[#8B5CF6]" />
              Active Sessions &amp; Devices
            </h2>
            <p className="text-sm text-[#F8FAFC]/70 mt-1">
              Revoke individual sessions or terminate access across all devices.
            </p>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runAction(
                { action: "logout_all_devices" },
                "Signed out from all devices."
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 px-4 py-2 text-xs font-semibold text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout From All Devices
          </button>
        </div>

        <div className="space-y-2.5">
          {data.sessions.map((s) => (
            <div
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#070B14] px-4 py-3 text-xs"
            >
              <div className="space-y-1">
                <p className="font-semibold text-[#F8FAFC]">
                  {s.portal} Portal ·{" "}
                  <span className="text-[#22D3EE] uppercase">
                    {s.aal_level}
                  </span>
                </p>
                <p className="text-[#F8FAFC]/60">
                  {s.device_info} · IP: {s.ip_address ?? "N/A"} · Last active{" "}
                  {new Date(s.last_active_at).toLocaleString()}
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  runAction(
                    { action: "revoke_session", sessionId: s.id },
                    "Session revoked."
                  )
                }
                className="rounded-lg border border-white/15 px-3 py-1.5 font-semibold text-red-200 hover:border-red-400"
              >
                Revoke
              </button>
            </div>
          ))}
          {data.sessions.length === 0 && (
            <p className="text-sm text-[#F8FAFC]/55">No tracked active sessions.</p>
          )}
        </div>
      </section>

      {/* Recent MFA Security Activity */}
      <section className="nexora-card rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#F8FAFC]">
          Recent Security Activity
        </h2>
        <div className="space-y-2">
          {data.mfaEvents.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070B14] px-4 py-2.5 text-xs"
            >
              <span className="font-mono text-[#22D3EE]">{ev.event_type}</span>
              <span className="text-[#F8FAFC]/60">
                IP: {ev.ip_address ?? "N/A"} ·{" "}
                {new Date(ev.created_at).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
