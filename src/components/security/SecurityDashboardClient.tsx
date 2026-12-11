"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MailPlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserX,
} from "lucide-react";

interface SecurityDashboardPayload {
  employees: Array<{
    id: string;
    email: string;
    full_name: string;
    account_status: string;
    mfa_enabled: boolean;
    require_mfa_reset: boolean;
    last_login_at: string | null;
    last_login_portal: string | null;
    user_roles: { role: string } | Array<{ role: string }> | null;
    employee_profiles:
      | { employee_code: string; department: string; job_title: string }
      | Array<{ employee_code: string; department: string; job_title: string }>
      | null;
  }>;
  sessions: Array<{
    id: string;
    user_id: string;
    portal: string;
    device_info: string;
    ip_address: string | null;
    aal_level: string;
    last_active_at: string;
    revoked_at: string | null;
  }>;
  loginEvents: Array<{
    id: string;
    email: string;
    portal: string;
    auth_method: string;
    success: boolean;
    failure_reason: string | null;
    ip_address: string | null;
    created_at: string;
  }>;
  invitations: Array<{
    id: string;
    email: string;
    full_name: string;
    assigned_role: string;
    department: string;
    status: string;
    expires_at: string;
    created_at: string;
  }>;
  alerts: Array<{
    id: string;
    severity: string;
    category: string;
    message: string;
    resolved_at: string | null;
    created_at: string;
  }>;
  auditLogs: Array<{
    id: string;
    actor_id: string | null;
    action: string;
    target_account_id: string | null;
    target_resource: string | null;
    previous_value: Record<string, unknown> | null;
    new_value: Record<string, unknown> | null;
    created_at: string;
  }>;
  recoveryRequests: Array<{
    id: string;
    user_id: string;
    recovery_type: string;
    status: string;
    notes: string | null;
    created_at: string;
  }>;
}

function extractRole(
  ur: { role: string } | Array<{ role: string }> | null
): string {
  if (!ur) return "CUSTOMER";
  return Array.isArray(ur) ? ur[0]?.role ?? "CUSTOMER" : ur.role;
}

export function SecurityDashboardClient() {
  const [data, setData] = useState<SecurityDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Employee Invitation Form State
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<
    "ADMIN" | "FINANCE" | "HR" | "WORKER" | "SUPER_ADMIN"
  >("WORKER");
  const [inviteDept, setInviteDept] = useState("Operations");
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/security");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load security dashboard.");
      } else {
        setData(json);
      }
    } catch {
      setError("Network error loading security telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function executeSecurityAction(
    payload: Record<string, unknown>,
    successMsg: string
  ) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Security action rejected.");
        setBusy(false);
        return;
      }
      if (json.inviteUrl) {
        setLatestInviteUrl(json.inviteUrl);
      }
      setNotice(successMsg);
      await loadData();
    } catch {
      setError("Network error executing security action.");
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    await executeSecurityAction(
      {
        action: "invite_employee",
        fullName: inviteName,
        email: inviteEmail,
        assignedRole: inviteRole,
        department: inviteDept,
      },
      `Staff invitation issued for ${inviteEmail} (${inviteRole}).`
    );
    setInviteName("");
    setInviteEmail("");
  }

  if (loading) {
    return (
      <div className="py-16 flex items-center justify-center gap-3 text-sm text-[#F8FAFC]/70">
        <Loader2 className="h-5 w-5 animate-spin text-[#22D3EE]" />
        Loading Super Admin Security Command...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="nexora-card rounded-2xl p-6 border-red-500/40 text-red-200 text-sm">
        {error ?? "Unable to load security command dashboard."}
      </div>
    );
  }

  const activeSessions = data.sessions.filter((s) => !s.revoked_at);
  const failedLogins = data.loginEvents.filter((l) => !l.success);
  const openAlerts = data.alerts.filter((a) => !a.resolved_at);
  const suspendedCount = data.employees.filter(
    (e) => e.account_status === "SUSPENDED"
  ).length;
  const staffAccounts = data.employees.filter(
    (e) => extractRole(e.user_roles) !== "CUSTOMER"
  );

  return (
    <div className="space-y-8">
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {latestInviteUrl && (
        <div className="nexora-card rounded-2xl p-5 border-[#22D3EE]/50 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
            Generated Single-Use Staff Invitation Link
          </p>
          <p className="font-mono text-xs break-all text-[#F8FAFC]/90 bg-[#070B14] p-3 rounded-lg border border-white/10">
            {latestInviteUrl}
          </p>
        </div>
      )}

      {/* Telemetry Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="nexora-card rounded-2xl p-5">
          <p className="text-xs text-[#F8FAFC]/60">Active Staff</p>
          <p className="mt-1 text-2xl font-bold text-[#F8FAFC]">
            {staffAccounts.length}
          </p>
        </div>
        <div className="nexora-card rounded-2xl p-5">
          <p className="text-xs text-[#F8FAFC]/60">Active Sessions</p>
          <p className="mt-1 text-2xl font-bold text-[#22D3EE]">
            {activeSessions.length}
          </p>
        </div>
        <div className="nexora-card rounded-2xl p-5">
          <p className="text-xs text-[#F8FAFC]/60">Failed Logins</p>
          <p className="mt-1 text-2xl font-bold text-amber-300">
            {failedLogins.length}
          </p>
        </div>
        <div className="nexora-card rounded-2xl p-5">
          <p className="text-xs text-[#F8FAFC]/60">Suspended Accounts</p>
          <p className="mt-1 text-2xl font-bold text-red-300">
            {suspendedCount}
          </p>
        </div>
        <div className="nexora-card rounded-2xl p-5">
          <p className="text-xs text-[#F8FAFC]/60">Open Security Alerts</p>
          <p className="mt-1 text-2xl font-bold text-[#8B5CF6]">
            {openAlerts.length}
          </p>
        </div>
      </section>

      {/* Invite Employee Form */}
      <section className="nexora-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
              <MailPlus className="h-5 w-5 text-[#22D3EE]" />
              Employee Invitation System
            </h2>
            <p className="text-xs text-[#F8FAFC]/65 mt-1">
              Staff cannot self-register. Issue time-limited, single-use,
              email-bound invitations with locked role assignment.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-semibold text-[#F8FAFC]/80 hover:border-[#22D3EE]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        <form
          onSubmit={handleInviteSubmit}
          className="grid gap-3 md:grid-cols-5 items-end"
        >
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-[#F8FAFC]/65 mb-1">
              Employee Name
            </label>
            <input
              type="text"
              required
              value={inviteName}
              onChange={(e) => setInviteName(e.target.value)}
              placeholder="Jane Doe"
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-3 py-2 text-sm text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-[#F8FAFC]/65 mb-1">
              Employee Email
            </label>
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="jane@nexoradigital.studio"
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-3 py-2 text-sm text-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-[#F8FAFC]/65 mb-1">
              Authorized Role
            </label>
            <select
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(
                  e.target.value as
                    | "ADMIN"
                    | "FINANCE"
                    | "HR"
                    | "WORKER"
                    | "SUPER_ADMIN"
                )
              }
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-3 py-2 text-sm text-[#F8FAFC]"
            >
              <option value="ADMIN">ADMIN</option>
              <option value="FINANCE">FINANCE</option>
              <option value="HR">HR</option>
              <option value="WORKER">WORKER</option>
              <option value="SUPER_ADMIN">SUPER_ADMIN</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-[#F8FAFC]/65 mb-1">
              Department
            </label>
            <input
              type="text"
              value={inviteDept}
              onChange={(e) => setInviteDept(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#070B14] px-3 py-2 text-sm text-[#F8FAFC]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#1677FF] hover:bg-[#1677FF]/90 px-4 py-2 text-sm font-semibold text-[#F8FAFC]"
          >
            Send Invitation
          </button>
        </form>

        {/* Recent Invitations */}
        <div className="space-y-2 pt-2">
          {data.invitations.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#070B14] px-4 py-2.5 text-xs"
            >
              <div>
                <span className="font-semibold text-[#F8FAFC]">
                  {inv.full_name}
                </span>{" "}
                <span className="text-[#22D3EE]">({inv.email})</span> ·{" "}
                <span className="text-[#8B5CF6] font-semibold">
                  {inv.assigned_role}
                </span>{" "}
                · Status: <span>{inv.status}</span>
              </div>
              {inv.status === "PENDING" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    executeSecurityAction(
                      { action: "revoke_invitation", invitationId: inv.id },
                      "Invitation revoked."
                    )
                  }
                  className="text-red-300 font-semibold hover:underline"
                >
                  Revoke Invite
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Employees, MFA Status & Privilege Control */}
      <section className="nexora-card rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#1677FF]" />
          Accounts, Roles &amp; MFA Status
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[#F8FAFC]/60">
              <tr>
                <th className="py-2 pr-4">Account</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">MFA</th>
                <th className="py-2 pr-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {data.employees.map((emp) => {
                const role = extractRole(emp.user_roles);
                return (
                  <tr key={emp.id}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-[#F8FAFC]">
                        {emp.full_name || emp.email}
                      </p>
                      <p className="text-[#F8FAFC]/55">{emp.email}</p>
                    </td>
                    <td className="py-3 pr-4 font-semibold text-[#8B5CF6]">
                      {role}
                    </td>
                    <td className="py-3 pr-4">{emp.account_status}</td>
                    <td className="py-3 pr-4">
                      {emp.mfa_enabled ? (
                        <span className="text-emerald-300">Enrolled</span>
                      ) : (
                        <span className="text-amber-300">Pending</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            executeSecurityAction(
                              {
                                action: "reset_employee_mfa",
                                targetUserId: emp.id,
                                reason: "Authorized Super Admin MFA reset",
                              },
                              `MFA reset initiated for ${emp.email}.`
                            )
                          }
                          className="rounded-lg border border-white/15 px-2.5 py-1 hover:border-[#22D3EE]"
                        >
                          Reset MFA
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            executeSecurityAction(
                              {
                                action: "revoke_all_sessions",
                                targetUserId: emp.id,
                              },
                              `Revoked all sessions for ${emp.email}.`
                            )
                          }
                          className="rounded-lg border border-white/15 px-2.5 py-1 hover:border-amber-400"
                        >
                          Revoke Sessions
                        </button>
                        {emp.account_status === "ACTIVE" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              executeSecurityAction(
                                {
                                  action: "suspend_account",
                                  targetUserId: emp.id,
                                  reason: "Suspended by Super Admin",
                                },
                                `Suspended ${emp.email}.`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-2.5 py-1 text-red-200 hover:bg-red-500/20"
                          >
                            <UserX className="h-3 w-3" />
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              executeSecurityAction(
                                {
                                  action: "activate_account",
                                  targetUserId: emp.id,
                                },
                                `Reactivated ${emp.email}.`
                              )
                            }
                            className="rounded-lg border border-emerald-500/40 px-2.5 py-1 text-emerald-200"
                          >
                            Activate
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Sessions & Security Alerts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="nexora-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#F8FAFC]">
            Active Sessions ({activeSessions.length})
          </h2>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {activeSessions.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070B14] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-[#F8FAFC]">
                    {s.portal} · {s.aal_level.toUpperCase()}
                  </p>
                  <p className="text-[#F8FAFC]/55">
                    IP: {s.ip_address ?? "N/A"} · {s.device_info.slice(0, 48)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    executeSecurityAction(
                      { action: "revoke_session", sessionId: s.id },
                      "Session revoked."
                    )
                  }
                  className="text-red-300 font-semibold hover:underline"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="nexora-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-[#8B5CF6]" />
            Security Alerts ({openAlerts.length} open)
          </h2>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {data.alerts.map((a) => (
              <div
                key={a.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-white/10 bg-[#070B14] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-amber-300">
                    [{a.severity}] {a.category}
                  </p>
                  <p className="text-[#F8FAFC]/80 mt-0.5">{a.message}</p>
                </div>
                {!a.resolved_at && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      executeSecurityAction(
                        { action: "resolve_alert", alertId: a.id },
                        "Alert resolved."
                      )
                    }
                    className="shrink-0 text-[#22D3EE] hover:underline font-semibold"
                  >
                    Resolve
                  </button>
                )}
              </div>
            ))}
            {data.alerts.length === 0 && (
              <p className="text-xs text-[#F8FAFC]/55">
                No security alerts recorded.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Recent Sign-Ins & Immutable Audit Logs */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="nexora-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#F8FAFC]">
            Recent Sign-Ins &amp; Failed Attempts
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {data.loginEvents.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#070B14] px-3.5 py-2 text-xs"
              >
                <div>
                  <span
                    className={`font-semibold ${
                      ev.success ? "text-emerald-300" : "text-red-300"
                    }`}
                  >
                    {ev.success ? "SUCCESS" : "DENIED"}
                  </span>{" "}
                  · {ev.email} ({ev.portal}/{ev.auth_method})
                  {ev.failure_reason && (
                    <span className="text-red-300/80">
                      {" "}
                      — {ev.failure_reason}
                    </span>
                  )}
                </div>
                <span className="text-[#F8FAFC]/50">
                  {new Date(ev.created_at).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="nexora-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#F8FAFC]">
            Immutable Security Audit Logs
          </h2>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {data.auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-white/10 bg-[#070B14] px-3.5 py-2 text-xs space-y-1"
              >
                <div className="flex justify-between">
                  <span className="font-mono font-semibold text-[#22D3EE]">
                    {log.action}
                  </span>
                  <span className="text-[#F8FAFC]/50">
                    {new Date(log.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="text-[#F8FAFC]/70">
                  Resource: {log.target_resource ?? "N/A"} · Actor:{" "}
                  {log.actor_id ?? "System"}
                </p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
