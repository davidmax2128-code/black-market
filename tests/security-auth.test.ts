import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { InMemorySupabaseMock, buildAuthContext } from "./helpers/mock-supabase";

vi.mock("server-only", () => ({}));

const mockState = {
  db: new InMemorySupabaseMock(),
  signUpResult: {
    data: { user: { id: "cust-new-1", email: "newcust@example.com" }, session: null },
    error: null as { message: string } | null,
  },
  exchangeResult: {
    data: { user: null as User | null },
    error: { message: "invalid_grant" } as { message: string } | null,
  },
};

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => mockState.db as unknown as SupabaseClient,
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    auth: {
      signUp: async () => mockState.signUpResult,
      exchangeCodeForSession: async () => mockState.exchangeResult,
      signOut: async () => ({ error: null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: "aal1" },
        }),
        listFactors: async () => ({ data: { totp: [] } }),
      },
    },
  }),
}));

import { POST as registerPost } from "@/app/api/auth/register/route";
import { GET as callbackGet } from "@/app/auth/callback/route";
import {
  createStaffInvitation,
  redeemStaffInvitation,
  validateInvitationToken,
} from "@/lib/auth/invitations";
import { resolvePostAuthFlow } from "@/lib/auth/oauth";
import { evaluateAuthorization } from "@/lib/auth/guards";
import { resetRateLimitForTests } from "@/lib/auth/security-utils";
import { SUPER_ADMIN_EMAIL } from "@/lib/auth/constants";

function makeGoogleUser(id: string, email: string): User {
  return {
    id,
    email,
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: "google" },
    user_metadata: { full_name: email.split("@")[0] },
    aud: "authenticated",
    created_at: new Date().toISOString(),
  } as User;
}

describe("MODULE 12 — AUTHENTICATION SECURITY", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-role-key";
    mockState.db = new InMemorySupabaseMock();
    resetRateLimitForTests();
    mockState.db.tables.profiles.push({
      id: "sa-1",
      email: "super@nexoradigital.studio",
      full_name: "Principal Super Admin",
      account_status: "ACTIVE",
    });
  });

  it("allows customer email registration and blocks staff role injection", async () => {
    // Attempt role escalation during registration -> MUST return 403
    const maliciousReq = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "attacker@example.com",
        password: "StrongPassword123!",
        fullName: "Attacker",
        role: "SUPER_ADMIN",
      }),
    });
    const maliciousRes = await registerPost(maliciousReq);
    expect(maliciousRes.status).toBe(403);
    expect(mockState.db.tables.security_alerts.length).toBeGreaterThan(0);

    // Legitimate customer registration -> succeeds and forces CUSTOMER role
    const validReq = new Request("http://localhost:3000/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "client@example.com",
        password: "StrongPassword123!",
        fullName: "Legitimate Client",
      }),
    });
    const validRes = await registerPost(validReq);
    expect(validRes.status).toBe(200);
    const roleRow = mockState.db.tables.user_roles.find(
      (r) => r.user_id === "cust-new-1"
    );
    expect(roleRow?.role).toBe("CUSTOMER");
  });

  it("allows customer Google sign-in and safely provisions/links customer profile", async () => {
    const googleUser = makeGoogleUser("cust-g-1", "google.client@example.com");
    const outcome = await resolvePostAuthFlow(
      mockState.db as unknown as SupabaseClient,
      {
        user: googleUser,
        portal: "CUSTOMER",
        authMethod: "GOOGLE_OAUTH",
        aal: "aal1",
        hasVerifiedTotpFactor: false,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      }
    );

    expect(outcome.allowed).toBe(true);
    if (outcome.allowed) {
      expect(outcome.role).toBe("CUSTOMER");
      expect(outcome.redirectTo).toBe("/customer");
    }
  });

  it("rejects uninvited staff Google sign-in even with corporate-looking email domain", async () => {
    const uninvitedUser = makeGoogleUser(
      "intruder-1",
      "ceo@nexoradigital.studio"
    );

    const outcome = await resolvePostAuthFlow(
      mockState.db as unknown as SupabaseClient,
      {
        user: uninvitedUser,
        portal: "ADMIN",
        authMethod: "GOOGLE_OAUTH",
        aal: "aal1",
        hasVerifiedTotpFactor: false,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      }
    );

    expect(outcome.allowed).toBe(false);
    if (!outcome.allowed) {
      expect(outcome.code).toBe("STAFF_INVITE_REQUIRED");
    }
    expect(mockState.db.tables.user_roles.length).toBe(0);
  });

  it("allows only the designated Gmail through the dedicated Super Admin login", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    await adminClient.from("user_roles").insert({
      user_id: "sa-google-1",
      role: "SUPER_ADMIN",
    });

    const allowed = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("sa-google-1", SUPER_ADMIN_EMAIL),
      portal: "SUPER_ADMIN",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(allowed.allowed).toBe(true);

    const denied = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("sa-google-2", "other-admin@gmail.com"),
      portal: "SUPER_ADMIN",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(denied.allowed).toBe(false);
    if (!denied.allowed) {
      expect(denied.code).toBe("SUPER_ADMIN_EMAIL_NOT_ALLOWED");
    }
  });

  it("rejects Super Admin authentication through the Admin login", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    await adminClient.from("user_roles").insert({
      user_id: "sa-admin-login",
      role: "SUPER_ADMIN",
    });

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("sa-admin-login", SUPER_ADMIN_EMAIL),
      portal: "ADMIN",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome.allowed).toBe(false);
    if (!outcome.allowed) {
      expect(outcome.code).toBe("SUPER_ADMIN_LOGIN_REQUIRED");
      expect(outcome.redirectTo).toBe("/super-admin/login?reason=super_admin_login_required");
    }
  });

  it("blocks existing Super Admin sessions for non-authorized emails", () => {
    const unauthorizedSuperAdmin = buildAuthContext({
      email: "old-super-admin@gmail.com",
      role: "SUPER_ADMIN",
      aal: "aal2",
    });

    const decision = evaluateAuthorization(unauthorizedSuperAdmin, {
      portal: "ADMIN",
    });

    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.code).toBe("FORBIDDEN_PORTAL");
    }
  });

  it("allows invited staff Google sign-in and enforces mandatory MFA enrollment", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const invite = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email: "finance.lead@nexoradigital.studio",
      fullName: "Finance Lead",
      assignedRole: "FINANCE",
    });
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;

    const rawToken = new URL(invite.inviteUrl).searchParams.get("token")!;
    const googleUser = makeGoogleUser(
      "fin-1",
      "finance.lead@nexoradigital.studio"
    );

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: googleUser,
      portal: "FINANCE",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      inviteToken: rawToken,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome.allowed).toBe(true);
    if (outcome.allowed) {
      expect(outcome.role).toBe("FINANCE");
      expect(outcome.redirectTo).toBe("/auth/mfa/enroll?portal=FINANCE");
    }
  });

  it("rejects invalid OAuth callback safely", async () => {
    const { NextRequest } = await import("next/server");
    const req = new NextRequest(
      "http://localhost:3000/auth/callback?portal=ADMIN&error=access_denied"
    );
    const res = await callbackGet(req);
    expect(res.status).toBe(307);
    const redirectUrl = new URL(res.headers.get("location")!);
    expect(redirectUrl.pathname).toBe("/admin/login");
    expect(redirectUrl.searchParams.get("reason")).toBe("oauth_denied");
  });

  it("reports OAuth provider errors separately from user cancellations", async () => {
    const { NextRequest } = await import("next/server");
    const req = new NextRequest(
      "http://localhost:3000/auth/callback?portal=CUSTOMER&error=server_error"
    );
    const res = await callbackGet(req);
    const redirectUrl = new URL(res.headers.get("location")!);

    expect(redirectUrl.pathname).toBe("/customer/login");
    expect(redirectUrl.searchParams.get("reason")).toBe("oauth_provider_error");
  });

  it("rejects expired, reused, and email-mismatched staff invitations", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const created = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email: "worker1@nexoradigital.studio",
      fullName: "Worker One",
      assignedRole: "WORKER",
      expiresInHours: 24,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const token = new URL(created.inviteUrl).searchParams.get("token")!;

    // 1. Wrong email identity must fail
    const wrongEmail = await redeemStaffInvitation(adminClient, {
      rawToken: token,
      userId: "wrong-user",
      authenticatedEmail: "impostor@gmail.com",
      emailVerified: true,
    });
    expect(wrongEmail.ok).toBe(false);
    if (!wrongEmail.ok) {
      expect(wrongEmail.code).toBe("EMAIL_IDENTITY_MISMATCH");
    }

    // 2. Correct email redeems once
    const firstRedeem = await redeemStaffInvitation(adminClient, {
      rawToken: token,
      userId: "worker-1",
      authenticatedEmail: "worker1@nexoradigital.studio",
      emailVerified: true,
    });
    expect(firstRedeem.ok).toBe(true);

    // 3. Retrying for the same authenticated identity is idempotent
    const retryRedeem = await redeemStaffInvitation(adminClient, {
      rawToken: token,
      userId: "worker-1",
      authenticatedEmail: "worker1@nexoradigital.studio",
      emailVerified: true,
    });
    expect(retryRedeem.ok).toBe(true);

    // 4. A different user cannot redeem the same token
    const otherUserRedeem = await redeemStaffInvitation(adminClient, {
      rawToken: token,
      userId: "worker-2",
      authenticatedEmail: "worker1@nexoradigital.studio",
      emailVerified: true,
    });
    expect(otherUserRedeem.ok).toBe(false);
    if (!otherUserRedeem.ok) {
      expect(otherUserRedeem.code).toBe("INVITATION_REUSED");
    }

    // 5. Expired invitation must fail
    const expiredInvite = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email: "worker2@nexoradigital.studio",
      fullName: "Worker Two",
      assignedRole: "WORKER",
    });
    if (!expiredInvite.ok) return;
    const expiredToken = new URL(expiredInvite.inviteUrl).searchParams.get(
      "token"
    )!;
    mockState.db.tables.staff_invitations[
      mockState.db.tables.staff_invitations.length - 1
    ].expires_at = new Date(Date.now() - 60_000).toISOString();

    const expiredCheck = await validateInvitationToken(
      adminClient,
      expiredToken
    );
    expect(expiredCheck.ok).toBe(false);
    if (!expiredCheck.ok) {
      expect(expiredCheck.code).toBe("INVITATION_EXPIRED");
    }
  });

  it("blocks suspended accounts across login and server guards", async () => {
    mockState.db.tables.profiles.push({
      id: "susp-1",
      email: "suspended@nexoradigital.studio",
      full_name: "Suspended Staff",
      account_status: "SUSPENDED",
    });
    mockState.db.tables.user_roles.push({
      user_id: "susp-1",
      role: "WORKER",
    });

    const outcome = await resolvePostAuthFlow(
      mockState.db as unknown as SupabaseClient,
      {
        user: makeGoogleUser("susp-1", "suspended@nexoradigital.studio"),
        portal: "WORKER",
        authMethod: "GOOGLE_OAUTH",
        aal: "aal2",
        hasVerifiedTotpFactor: true,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      }
    );
    expect(outcome.allowed).toBe(false);
    if (!outcome.allowed) {
      expect(outcome.code).toBe("ACCOUNT_SUSPENDED");
    }

    const ctx = buildAuthContext({
      userId: "susp-1",
      role: "WORKER",
      accountStatus: "SUSPENDED",
    });
    const guard = evaluateAuthorization(ctx, { portal: "WORKER" });
    expect(guard.allowed).toBe(false);
    if (!guard.allowed) {
      expect(guard.status).toBe(403);
      expect(guard.code).toBe("ACCOUNT_SUSPENDED");
    }
  });
});
