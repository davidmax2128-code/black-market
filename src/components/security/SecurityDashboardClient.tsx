"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Loader2,
  MailPlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserX,
} from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";

const INVITABLE_ROLES = ["ADMIN", "FINANCE", "WORKER", "SUPER_ADMIN"] as const;
type InvitableRole = (typeof INVITABLE_ROLES)[number];

interface SecurityDashboardPayload {
  employees: Array<{
    id: string;
    email: string;
    full_name: string;
    account_status: string;
    mfa_enabled: boolean;
    require_mfa_reset: boolean;
    finance_passkey_count: number;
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
    job_title: string;
    workspace_domain_hint: string | null;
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

function isInvitableRole(role: string): role is InvitableRole {
  return INVITABLE_ROLES.some((candidate) => candidate === role);
}

export function SecurityDashboardClient() {
  const [data, setData] = useState<SecurityDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTone, setNoticeTone] = useState<"success" | "warning">("success");

  // Employee Invitation Form State
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<InvitableRole>("ADMIN");
  const [inviteDept, setInviteDept] = useState("Operations");
  const [latestInvite, setLatestInvite] = useState<{
    invitationId: string;
    url: string;
  } | null>(null);
  const [inviteToReplace, setInviteToReplace] =
    useState<SecurityDashboardPayload["invitations"][number] | null>(null);
  const [invitationTab, setInvitationTab] = useState<"create" | "history">("create");

  const loadData = useCallback(async (background = false) => {
    if (background) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    setErrorCode(null);
    try {
      const res = await fetch("/api/admin/security");
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Failed to load security dashboard.");
        setErrorCode(json.code ?? null);
      } else {
        setData(json);
      }
    } catch {
      setError("Network error loading security telemetry.");
    } finally {
      if (background) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function executeSecurityAction(
    payload: Record<string, unknown>,
    successMsg: string
  ): Promise<boolean> {
    setError(null);
    setErrorCode(null);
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
        setErrorCode(json.code ?? null);
        return false;
      }
      const hasInviteLink =
        typeof json.invitationId === "string" &&
        typeof json.inviteUrl === "string";
      if (payload.action === "invite_employee") {
        setLatestInvite(
          hasInviteLink
            ? { invitationId: json.invitationId, url: json.inviteUrl }
            : null
        );
      } else if (
        payload.action === "revoke_invitation" &&
        latestInvite?.invitationId === payload.invitationId
      ) {
        setLatestInvite(null);
      }
      const emailUndelivered =
        payload.action === "invite_employee" && json.emailDelivered === false;
      const inviteLinkMissing =
        payload.action === "invite_employee" && !hasInviteLink;
      setNoticeTone(
        emailUndelivered || inviteLinkMissing ? "warning" : "success"
      );
      setNotice(
        inviteLinkMissing
          ? "Invitation created, but its link was not returned. Check the recipient's email before creating a replacement."
          : emailUndelivered
            ? `Invitation created, but email delivery failed${
                json.emailError ? `: ${json.emailError}` : ""
              }. Share the generated single-use link securely.`
            : successMsg
      );
      await loadData(true);
      return true;
    } catch {
      setError("Network error executing security action.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    const created = await executeSecurityAction(
      {
        action: "invite_employee",
        fullName: inviteName,
        email: inviteEmail,
        assignedRole: inviteRole,
        department: inviteDept,
      },
      `Staff invitation issued for ${inviteEmail} (${inviteRole}).`
    );
    if (created) {
      setInviteName("");
      setInviteEmail("");
      setInvitationTab("history");
    }
  }

  async function handleReplaceInvitation() {
    if (!inviteToReplace || !isInvitableRole(inviteToReplace.assigned_role)) {
      setError("This invitation has an unsupported role and cannot be replaced.");
      setInviteToReplace(null);
      return;
    }

    const invitation = inviteToReplace;
    const created = await executeSecurityAction(
      {
        action: "invite_employee",
        fullName: invitation.full_name,
        email: invitation.email,
        assignedRole: invitation.assigned_role,
        department: invitation.department,
        jobTitle: invitation.job_title,
        workspaceDomainHint: invitation.workspace_domain_hint ?? undefined,
      },
      `A replacement invitation was issued for ${invitation.email}. Previous pending links for this email are no longer valid.`
    );
    if (created) {
      setInvitationTab("history");
      setInviteToReplace(null);
    }
  }

  async function copyInvitationLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setError(null);
      setNoticeTone("success");
      setNotice("Invitation link copied. Share it securely with the invited employee.");
    } catch {
      setError(
        "Clipboard access is unavailable. Select the invitation link to copy it manually."
      );
    }
  }

  function handleInvitationTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>
  ) {
    const tabs = ["create", "history"] as const;
    const currentIndex = tabs.indexOf(invitationTab);
    let nextIndex: number | null = null;

    switch (event.key) {
      case "ArrowRight":
        nextIndex = (currentIndex + 1) % tabs.length;
        break;
      case "ArrowLeft":
        nextIndex = (currentIndex + tabs.length - 1) % tabs.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = tabs.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    const nextTab = tabs[nextIndex];
    setInvitationTab(nextTab);
    document.getElementById(`security-invitation-tab-${nextTab}`)?.focus();
  }

  if (loading) {
    return (
      <div className="security-dashboard-loading">
        <Loader2 className="h-5 w-5 animate-spin text-[#22D3EE]" />
        Loading Super Admin Security Command...
      </div>
    );
  }

  if (!data) {
    return (
      <div role="alert" className="security-dashboard-alert security-dashboard-alert-error">
        <AlertTriangle className="h-4 w-4 shrink-0" />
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
    <div className="security-dashboard space-y-8">
      {error && (
        <div role="alert" className="security-dashboard-alert security-dashboard-alert-error">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <span>{error}</span>
            {errorCode === "MFA_STEPUP_REQUIRED" && (
              <Link href="/settings/security" className="security-dashboard-alert-link">
                Open Security Settings to verify MFA
              </Link>
            )}
          </div>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`security-dashboard-alert ${
            noticeTone === "warning"
              ? "security-dashboard-alert-warning"
              : "security-dashboard-alert-success"
          }`}
        >
          {noticeTone === "warning" ? (
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <span>{notice}</span>
        </div>
      )}

      {latestInvite && (
        <section
          className="security-invitation-generated"
          aria-labelledby="security-generated-invitation-title"
        >
          <div className="security-invitation-generated-heading">
            <div>
              <p className="security-invitation-eyebrow">READY TO SHARE</p>
              <h2 id="security-generated-invitation-title">
                New invitation link
              </h2>
              <p>
                This single-use link is visible only until this page is
                refreshed. Copy it now or generate a replacement from the
                pending invitation history.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyInvitationLink(latestInvite.url)}
              className="security-invitation-copy security-invitation-copy-prominent"
            >
              <Copy className="h-4 w-4" />
              Copy invitation link
            </button>
          </div>
          <a
            href={latestInvite.url}
            target="_blank"
            rel="noopener noreferrer"
            className="security-invitation-generated-url"
          >
            {latestInvite.url}
          </a>
        </section>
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
      <section className="security-invitation-card">
        <div className="security-invitation-heading">
          <div>
            <p className="security-invitation-eyebrow">STAFF ACCESS</p>
            <h2>
              <span><MailPlus className="h-5 w-5" /></span>
              Employee invitations
            </h2>
            <p>
              Staff cannot self-register. Issue time-limited, single-use,
              email-bound invitations with a locked role. Links expire after
              48 hours.
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing || busy}
            className="security-invitation-refresh"
          >
            {refreshing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </div>

        <div
          className="security-invitation-tabs"
          role="tablist"
          aria-label="Employee invitation views"
        >
          <button
            id="security-invitation-tab-create"
            type="button"
            role="tab"
            aria-selected={invitationTab === "create"}
            aria-controls="security-invitation-panel-create"
            tabIndex={invitationTab === "create" ? 0 : -1}
            className="security-invitation-tab"
            onClick={() => setInvitationTab("create")}
            onKeyDown={handleInvitationTabKeyDown}
          >
            Create invitation
          </button>
          <button
            id="security-invitation-tab-history"
            type="button"
            role="tab"
            aria-selected={invitationTab === "history"}
            aria-controls="security-invitation-panel-history"
            tabIndex={invitationTab === "history" ? 0 : -1}
            className="security-invitation-tab"
            onClick={() => setInvitationTab("history")}
            onKeyDown={handleInvitationTabKeyDown}
          >
            Invitation history
            <span className="security-invitation-tab-count">
              {data.invitations.length}
            </span>
          </button>
        </div>

        {invitationTab === "create" ? (
          <div
            id="security-invitation-panel-create"
            role="tabpanel"
            aria-labelledby="security-invitation-tab-create"
            tabIndex={0}
            className="security-invitation-panel"
          >
            <form onSubmit={handleInviteSubmit} className="security-invite-form">
              <div className="security-invite-field">
                <label htmlFor="security-invite-name">Employee name</label>
                <input
                  id="security-invite-name"
                  name="fullName"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="security-invite-input"
                />
              </div>
              <div className="security-invite-field">
                <label htmlFor="security-invite-email">Employee email</label>
                <input
                  id="security-invite-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="security-invite-input"
                />
              </div>
              <div className="security-invite-field">
                <label htmlFor="security-invite-role">Authorized role</label>
                <select
                  id="security-invite-role"
                  name="assignedRole"
                  value={inviteRole}
                  onChange={(e) => {
                    if (isInvitableRole(e.target.value)) {
                      setInviteRole(e.target.value);
                    }
                  }}
                  className="security-invite-input"
                >
                  <option value="ADMIN">ADMIN</option>
                  <option value="FINANCE">FINANCE</option>
                  <option value="WORKER">WORKER</option>
                  <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                </select>
              </div>
              <div className="security-invite-field">
                <label htmlFor="security-invite-department">Department</label>
                <input
                  id="security-invite-department"
                  name="department"
                  type="text"
                  maxLength={80}
                  value={inviteDept}
                  onChange={(e) => setInviteDept(e.target.value)}
                  className="security-invite-input"
                />
              </div>
              <button
                type="submit"
                disabled={busy || refreshing}
                aria-busy={busy}
                className="security-invite-submit"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {busy ? "Sending invitation..." : "Send invitation"}
              </button>
            </form>
          </div>
        ) : (
          <div
            id="security-invitation-panel-history"
            role="tabpanel"
            aria-labelledby="security-invitation-tab-history"
            tabIndex={0}
            className="security-invitation-panel"
          >
            <div className="security-invitation-list">
              {data.invitations.length === 0 && (
                <p className="security-invitation-empty">
                  No invitations have been issued yet.
                </p>
              )}
              {data.invitations.map((inv) => (
                <div key={inv.id} className="security-invitation-row">
                  <div className="security-invitation-details">
                    <span className="security-invitation-name">
                      {inv.full_name}
                    </span>{" "}
                    <span className="security-invitation-email">
                      ({inv.email})
                    </span>
                    <span className="security-invitation-role">
                      {inv.assigned_role}
                    </span>
                    <span className="security-invitation-status-label">
                      Status
                    </span>
                    <span
                      className="security-invitation-status"
                      data-status={inv.status}
                    >
                      {inv.status}
                    </span>
                  </div>
                  <div className="security-invitation-row-side">
                    {inv.status === "PENDING" &&
                      latestInvite?.invitationId === inv.id && (
                        <span className="security-invitation-link-note">
                          Link shown above. Copy it before leaving this page.
                        </span>
                      )}
                    {inv.status === "PENDING" && (
                      <>
                        {latestInvite?.invitationId !== inv.id && (
                          <span className="security-invitation-link-note">
                            The original link cannot be recovered. Reissuing
                            invalidates pending links for this email.
                          </span>
                        )}
                        {latestInvite?.invitationId !== inv.id && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setInviteToReplace(inv)}
                            className="security-invitation-replace"
                          >
                            Generate new link
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            executeSecurityAction(
                              {
                                action: "revoke_invitation",
                                invitationId: inv.id,
                              },
                              "Invitation revoked."
                            )
                          }
                          className="security-invitation-revoke"
                        >
                          Revoke Invite
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <Dialog
          open={inviteToReplace !== null}
          onClose={() => setInviteToReplace(null)}
          title="Generate a replacement invitation?"
        >
          <p className="text-sm leading-6 text-slate-300">
            {inviteToReplace
              ? `A new single-use link will be sent to ${inviteToReplace.email}. All pending links for this email will stop working immediately.`
              : ""}
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setInviteToReplace(null)}
              className="rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-200 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleReplaceInvitation()}
              className="security-invite-submit"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {busy ? "Generating link..." : "Replace and generate link"}
            </button>
          </div>
        </Dialog>
      </section>

      {/* Employee access and privilege control */}
      <section className="nexora-card rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#F8FAFC] flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#1677FF]" />
          Accounts, Roles &amp; Access
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-white/10 text-[#F8FAFC]/60">
              <tr>
                <th className="py-2 pr-4">Account</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 pr-4">Sign-in MFA</th>
                <th className="py-2 pr-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {data.employees.map((emp) => {
                const role = extractRole(emp.user_roles);
                const isEmployeeRole =
                  role === "ADMIN" ||
                  role === "FINANCE" ||
                  role === "WORKER";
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
                      {role === "FINANCE" ? (
                        emp.finance_passkey_count > 0 ? (
                          <span className="text-emerald-300">Passkey · enrolled</span>
                        ) : (
                          <span className="text-amber-300">Passkey · pending</span>
                        )
                      ) : role === "SUPER_ADMIN" ||
                        role === "ADMIN" ||
                        role === "HR" ? (
                        emp.mfa_enabled ? (
                          <span className="text-emerald-300">TOTP · enrolled</span>
                        ) : (
                          <span className="text-amber-300">TOTP · pending</span>
                        )
                      ) : (
                        <span className="text-[#F8FAFC]/55">Not required</span>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap gap-2">
                        {isEmployeeRole && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              executeSecurityAction(
                                {
                                  action: "reset_employee_mfa",
                                  targetUserId: emp.id,
                                  reason: "Super Admin reset staff authentication factor",
                                },
                                role === "FINANCE"
                                  ? `Reset Finance passkeys and revoked sessions for ${emp.email}.`
                                  : `Reset TOTP and revoked sessions for ${emp.email}.`
                              )
                            }
                            className="rounded-lg border border-white/15 px-2.5 py-1 hover:border-[#22D3EE]"
                          >
                            {role === "FINANCE"
                              ? "Reset Finance passkeys"
                              : "Reset staff TOTP"}
                          </button>
                        )}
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
