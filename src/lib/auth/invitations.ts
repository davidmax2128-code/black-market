import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAuditLog, recordLoginEvent } from "@/lib/auth/audit";
import { sendStaffInvitationEmail } from "@/lib/auth/email";
import { ROLE_TO_DEFAULT_PORTAL } from "@/lib/auth/constants";
import {
  generateSecureToken,
  getAppUrl,
  isValidEmail,
  normalizeEmail,
  sha256Hex,
} from "@/lib/auth/security-utils";
import type { PortalType, StaffRole } from "@/lib/types/auth";

export interface StaffInvitationRecord {
  id: string;
  token_hash: string;
  email: string;
  full_name: string;
  assigned_role: StaffRole;
  department: string;
  job_title: string;
  workspace_domain_hint: string | null;
  status: "PENDING" | "REDEEMED" | "EXPIRED" | "REVOKED";
  invited_by: string;
  expires_at: string;
  redeemed_at: string | null;
  redeemed_by: string | null;
  revoked_at: string | null;
  created_at: string;
}

const ALLOWED_INVITE_ROLES: readonly StaffRole[] = [
  "FINANCE",
  "WORKER",
  "SUPER_ADMIN",
];

export async function createStaffInvitation(
  adminClient: SupabaseClient,
  params: {
    actorId: string;
    actorRole: StaffRole;
    email: string;
    fullName: string;
    assignedRole: StaffRole;
    department?: string;
    jobTitle?: string;
    workspaceDomainHint?: string;
    expiresInHours?: number;
    appUrl?: string;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<
  | {
      ok: true;
      invitationId: string;
      inviteUrl: string;
      expiresAt: string;
      emailDelivered: boolean;
      emailError?: string;
    }
  | { ok: false; error: string }
> {
  const fullName = params.fullName.trim();
  if (fullName.length < 2 || fullName.length > 100) {
    return {
      ok: false,
      error: "Employee name must be between 2 and 100 characters.",
    };
  }

  const email = normalizeEmail(params.email);
  if (!isValidEmail(email)) {
    return { ok: false, error: "Invalid employee email address." };
  }

  if (!ALLOWED_INVITE_ROLES.includes(params.assignedRole)) {
    return { ok: false, error: "Invalid staff role specified." };
  }

  // Only Super Admin may invite another Super Admin (or any staff via security dashboard)
  if (params.actorRole !== "SUPER_ADMIN") {
    return {
      ok: false,
      error: "Only an AAL2-verified Super Admin may issue staff invitations.",
    };
  }

  // Revoke any stale pending invitations for the same email to keep one active invite
  await adminClient
    .from("staff_invitations")
    .update({
      status: "REVOKED",
      revoked_at: new Date().toISOString(),
      revoked_by: params.actorId,
    })
    .eq("email", email)
    .eq("status", "PENDING");

  const rawToken = generateSecureToken(32);
  const tokenHash = sha256Hex(rawToken);
  const hours = Math.min(Math.max(params.expiresInHours ?? 48, 1), 168);
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();

  const { data, error } = await adminClient
    .from("staff_invitations")
    .insert({
      token_hash: tokenHash,
      email,
      full_name: fullName,
      assigned_role: params.assignedRole,
      department: params.department?.trim() || "Operations",
      job_title: params.jobTitle?.trim() || params.assignedRole,
      workspace_domain_hint: params.workspaceDomainHint?.trim() || null,
      status: "PENDING",
      invited_by: params.actorId,
      expires_at: expiresAt,
    })
    .select("id")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Failed to persist staff invitation.",
    };
  }

  const baseUrl = getAppUrl(params.appUrl);
  const inviteUrl = `${baseUrl}/auth/invite?token=${encodeURIComponent(rawToken)}`;

  const emailResult = await sendStaffInvitationEmail({
    to: email,
    fullName,
    role: params.assignedRole,
    inviteUrl,
    expiresAtIso: expiresAt,
  });

  await recordAuditLog(adminClient, {
    actorId: params.actorId,
    action: "STAFF_INVITATION_CREATED",
    targetResource: `staff_invitations:${data.id}`,
    newValue: {
      email,
      assigned_role: params.assignedRole,
      expires_at: expiresAt,
    },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return {
    ok: true,
    invitationId: data.id,
    inviteUrl,
    expiresAt,
    emailDelivered: emailResult.delivered,
    ...(emailResult.error ? { emailError: emailResult.error } : {}),
  };
}

export async function validateInvitationToken(
  adminClient: SupabaseClient,
  rawToken: string
): Promise<
  | { ok: true; invitation: StaffInvitationRecord }
  | {
      ok: false;
      code:
        | "INVALID_TOKEN"
        | "INVITATION_REVOKED"
        | "INVITATION_REUSED"
        | "INVITATION_EXPIRED";
      error: string;
    }
> {
  if (!rawToken || rawToken.length < 16) {
    return {
      ok: false,
      code: "INVALID_TOKEN",
      error: "Invalid invitation token.",
    };
  }

  const tokenHash = sha256Hex(rawToken);
  const { data: invitation } = await adminClient
    .from("staff_invitations")
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!invitation) {
    return {
      ok: false,
      code: "INVALID_TOKEN",
      error: "Invitation token was not found.",
    };
  }

  const typed = invitation as StaffInvitationRecord;

  if (typed.status === "REVOKED") {
    return {
      ok: false,
      code: "INVITATION_REVOKED",
      error: "This invitation has been revoked by an administrator.",
    };
  }

  if (typed.status === "REDEEMED") {
    return {
      ok: false,
      code: "INVITATION_REUSED",
      error: "This single-use invitation has already been redeemed.",
    };
  }

  if (
    typed.status === "EXPIRED" ||
    new Date(typed.expires_at).getTime() < Date.now()
  ) {
    if (typed.status === "PENDING") {
      await adminClient
        .from("staff_invitations")
        .update({ status: "EXPIRED" })
        .eq("id", typed.id);
    }
    return {
      ok: false,
      code: "INVITATION_EXPIRED",
      error: "This invitation has expired. Request a new invitation from Super Admin.",
    };
  }

  return { ok: true, invitation: typed };
}

export async function redeemStaffInvitation(
  adminClient: SupabaseClient,
  params: {
    rawToken?: string;
    invitationId?: string;
    userId: string;
    authenticatedEmail: string;
    emailVerified?: boolean;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<
  | { ok: true; assignedRole: StaffRole; portal: PortalType }
  | { ok: false; code: string; error: string }
> {
  let invitation: StaffInvitationRecord | null = null;

  if (params.rawToken) {
    const tokenHash = sha256Hex(params.rawToken);
    const { data: existingInvitation } = await adminClient
      .from("staff_invitations")
      .select("*")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (existingInvitation) {
      const reusedInvitation = existingInvitation as StaffInvitationRecord;
      const normalizedAuthEmail = normalizeEmail(params.authenticatedEmail);
      const normalizedInviteEmail = normalizeEmail(reusedInvitation.email);

      if (
        reusedInvitation.status === "REDEEMED" &&
        reusedInvitation.redeemed_by === params.userId &&
        params.emailVerified !== false &&
        normalizedAuthEmail === normalizedInviteEmail
      ) {
        const portal: PortalType =
          ROLE_TO_DEFAULT_PORTAL[reusedInvitation.assigned_role];

        return {
          ok: true,
          assignedRole: reusedInvitation.assigned_role,
          portal,
        };
      }
    }

    const validated = await validateInvitationToken(adminClient, params.rawToken);
    if (!validated.ok) {
      return validated;
    }
    invitation = validated.invitation;
  } else if (params.invitationId) {
    const { data } = await adminClient
      .from("staff_invitations")
      .select("*")
      .eq("id", params.invitationId)
      .eq("status", "PENDING")
      .maybeSingle();
    if (!data) {
      return {
        ok: false,
        code: "INVALID_TOKEN",
        error: "No active staff invitation found.",
      };
    }
    if (new Date(data.expires_at).getTime() < Date.now()) {
      await adminClient
        .from("staff_invitations")
        .update({ status: "EXPIRED" })
        .eq("id", data.id);
      return {
        ok: false,
        code: "INVITATION_EXPIRED",
        error: "Staff invitation has expired.",
      };
    }
    invitation = data as StaffInvitationRecord;
  }

  if (!invitation) {
    return {
      ok: false,
      code: "INVALID_TOKEN",
      error: "Invitation token is required.",
    };
  }

  if (params.emailVerified === false) {
    return {
      ok: false,
      code: "EMAIL_NOT_VERIFIED",
      error: "Verified email identity is required to redeem a staff invitation.",
    };
  }

  const normalizedAuthEmail = normalizeEmail(params.authenticatedEmail);
  const normalizedInviteEmail = normalizeEmail(invitation.email);

  if (normalizedAuthEmail !== normalizedInviteEmail) {
    await recordAuditLog(adminClient, {
      actorId: params.userId,
      action: "STAFF_INVITATION_EMAIL_MISMATCH",
      targetAccountId: params.userId,
      targetResource: `staff_invitations:${invitation.id}`,
      newValue: {
        authenticated_email: normalizedAuthEmail,
        invited_email: normalizedInviteEmail,
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return {
      ok: false,
      code: "EMAIL_IDENTITY_MISMATCH",
      error:
        "Signed-in Google/email identity does not match the invited employee email address.",
    };
  }

  // Atomic single-use redemption guard
  const nowIso = new Date().toISOString();
  const { data: redeemedRow, error: redeemError } = await adminClient
    .from("staff_invitations")
    .update({
      status: "REDEEMED",
      redeemed_at: nowIso,
      redeemed_by: params.userId,
    })
    .eq("id", invitation.id)
    .eq("status", "PENDING")
    .select("id")
    .maybeSingle();

  if (redeemError || !redeemedRow) {
    const {
      data: latestInvitation,
      error: latestInvitationError,
    } = await adminClient
      .from("staff_invitations")
      .select("*")
      .eq("id", invitation.id)
      .maybeSingle();

    if (latestInvitationError) {
      console.error("Could not verify staff invitation redemption status.", {
        invitationId: invitation.id,
        error: latestInvitationError.message,
      });
      return {
        ok: false,
        code: "INVITATION_REDEMPTION_FAILED",
        error:
          "We could not confirm the invitation status. Try again, or ask a Super Admin to issue a replacement link.",
      };
    }

    if (
      latestInvitation?.status === "REDEEMED" &&
      latestInvitation.redeemed_by === params.userId &&
      normalizeEmail(latestInvitation.email) === normalizedAuthEmail
    ) {
      const portal: PortalType =
        ROLE_TO_DEFAULT_PORTAL[
          (latestInvitation as StaffInvitationRecord).assigned_role
        ];

      return {
        ok: true,
        assignedRole: latestInvitation.assigned_role,
        portal,
      };
    }

    if (latestInvitation?.status === "REVOKED") {
      return {
        ok: false,
        code: "INVITATION_REVOKED",
        error: "This invitation has been revoked by an administrator.",
      };
    }

    if (
      latestInvitation?.status === "EXPIRED" ||
      (latestInvitation?.status === "PENDING" &&
        new Date(latestInvitation.expires_at).getTime() < Date.now())
    ) {
      return {
        ok: false,
        code: "INVITATION_EXPIRED",
        error: "This invitation has expired. Ask an administrator to issue a new one.",
      };
    }

    if (latestInvitation?.status === "REDEEMED") {
      return {
        ok: false,
        code: "INVITATION_REUSED",
        error: "This invitation has already been redeemed by another account.",
      };
    }

    console.error("Staff invitation redemption did not complete.", {
      invitationId: invitation.id,
      error:
        redeemError?.message ??
        "No pending invitation row was updated during redemption.",
    });
    return {
      ok: false,
      code: "INVITATION_REDEMPTION_FAILED",
      error:
        "This invitation is still active, but sign-in could not finish. Try again with the invited account. If it keeps failing, ask a Super Admin to issue a replacement link.",
    };
  }

  // Provision profile, role (locked to invitation.assigned_role), and employee_profiles
  await adminClient.from("profiles").upsert(
    {
      id: params.userId,
      email: normalizedAuthEmail,
      full_name: invitation.full_name,
      account_status: "ACTIVE",
      last_login_at: nowIso,
      last_login_ip: params.ipAddress ?? null,
      last_login_user_agent: params.userAgent ?? null,
    },
    { onConflict: "id" }
  );

  await adminClient.from("user_roles").upsert(
    {
      user_id: params.userId,
      role: invitation.assigned_role,
      assigned_by: invitation.invited_by,
      assigned_at: nowIso,
    },
    { onConflict: "user_id" }
  );

  const empCode = `NEX-${invitation.assigned_role.slice(0, 3)}-${params.userId
    .slice(0, 6)
    .toUpperCase()}`;

  await adminClient.from("employee_profiles").upsert(
    {
      user_id: params.userId,
      employee_code: empCode,
      department: invitation.department,
      job_title: invitation.job_title,
      employment_status: "ACTIVE",
      workspace_email: normalizedAuthEmail,
      invited_by: invitation.invited_by,
    },
    { onConflict: "user_id" }
  );

  const portal: PortalType =
    ROLE_TO_DEFAULT_PORTAL[invitation.assigned_role];

  await Promise.all([
    recordAuditLog(adminClient, {
      actorId: params.userId,
      action: "STAFF_INVITATION_REDEEMED",
      targetAccountId: params.userId,
      targetResource: `staff_invitations:${invitation.id}`,
      newValue: {
        email: normalizedAuthEmail,
        assigned_role: invitation.assigned_role,
      },
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    }),
    recordLoginEvent(adminClient, {
      userId: params.userId,
      email: normalizedAuthEmail,
      portal,
      authMethod: "INVITE_REDEEM",
      success: true,
      aalLevel: "aal1",
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    }),
  ]);

  return {
    ok: true,
    assignedRole: invitation.assigned_role,
    portal,
  };
}

export async function revokeStaffInvitation(
  adminClient: SupabaseClient,
  params: {
    invitationId: string;
    actorId: string;
    ipAddress?: string;
    userAgent?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  const { data, error } = await adminClient
    .from("staff_invitations")
    .update({
      status: "REVOKED",
      revoked_at: new Date().toISOString(),
      revoked_by: params.actorId,
    })
    .eq("id", params.invitationId)
    .eq("status", "PENDING")
    .select("id, email, assigned_role")
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: error?.message ?? "Pending invitation not found.",
    };
  }

  await recordAuditLog(adminClient, {
    actorId: params.actorId,
    action: "STAFF_INVITATION_REVOKED",
    targetResource: `staff_invitations:${data.id}`,
    previousValue: { status: "PENDING", email: data.email },
    newValue: { status: "REVOKED" },
    ipAddress: params.ipAddress,
    userAgent: params.userAgent,
  });

  return { ok: true };
}
