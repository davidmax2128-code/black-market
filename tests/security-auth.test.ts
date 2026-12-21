import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { InMemorySupabaseMock, buildAuthContext } from "./helpers/mock-supabase";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

const mockState = {
  db: new InMemorySupabaseMock(),
  signUpResult: {
    data: {
      user: { id: "cust-new-1", email: "newcust@example.com" },
      session: null as { access_token: string; refresh_token: string } | null,
    },
    error: null as { message: string } | null,
  },
  signOutCount: 0,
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
      signOut: async () => {
        mockState.signOutCount += 1;
        return { error: null };
      },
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
import { registerActiveSession } from "@/lib/auth/session";
import { resolvePostAuthFlow } from "@/lib/auth/oauth";
import { evaluateAuthorization } from "@/lib/auth/guards";
import { resetRateLimitForTests } from "@/lib/auth/security-utils";
const SUPER_ADMIN_EMAIL = "super.admin@example.com";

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
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://mock.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "mock-anon-key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service-role-key";
    process.env.SUPER_ADMIN_EMAIL = SUPER_ADMIN_EMAIL;
    mockState.db = new InMemorySupabaseMock();
    mockState.signUpResult.data.session = null;
    mockState.signOutCount = 0;
    resetRateLimitForTests();
    mockState.db.tables.profiles.push({
      id: "sa-1",
      email: "super@nexoradigital.studio",
      full_name: "Principal Super Admin",
      account_status: "ACTIVE",
    });
  });

  it("allows customer email registration and blocks staff role injection", async () => {
    const missingPhoneRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "missing-phone@example.com",
          password: "StrongPassword123!",
          fullName: "No Phone",
        }),
      })
    );
    expect(missingPhoneRes.status).toBe(400);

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
        phoneNumber: "9876543210",
      }),
    });
    const validRes = await registerPost(validReq);
    expect(validRes.status).toBe(200);
    const roleRow = mockState.db.tables.user_roles.find(
      (r) => r.user_id === "cust-new-1"
    );
    expect(roleRow?.role).toBe("CUSTOMER");
    expect(
      mockState.db.tables.customer_contact_details.find(
        (row) => row.customer_id === "cust-new-1"
      )?.phone_number
    ).toBe("+919876543210");
    expect(
      (mockState.db.tables.customer_phone_pending ?? []).some(
        (row) => row.customer_id === "cust-new-1"
      )
    ).toBe(false);
    await expect(validRes.json()).resolves.toMatchObject({
      requiresPhoneVerification: false,
    });
  });

  it("registers an active custom session when email signup returns a Supabase session", async () => {
    mockState.signUpResult.data.session = {
      access_token: "access-token",
      refresh_token: "refresh-token",
    };

    const response = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "client@example.com",
          password: "StrongPassword123!",
          fullName: "Legitimate Client",
          phoneNumber: "+919876543210",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(
      mockState.db.tables.active_sessions.some(
        (row) => row.user_id === "cust-new-1"
      )
    ).toBe(true);
  });

  it("signs out and fails registration when custom session insertion fails", async () => {
    mockState.signUpResult.data.session = {
      access_token: "access-token",
      refresh_token: "refresh-token",
    };
    mockState.db.queryErrors.active_sessions = {
      message: "session insert unavailable",
    };

    const response = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "client@example.com",
          password: "StrongPassword123!",
          fullName: "Legitimate Client",
          phoneNumber: "+919876543210",
        }),
      })
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      code: "SESSION_REGISTRATION_FAILED",
    });
    expect(mockState.signOutCount).toBe(1);
    expect(mockState.db.tables.active_sessions).toHaveLength(0);
  });

  it("does not overwrite an existing staff role during customer registration", async () => {
    mockState.db.tables.profiles.push({
      id: "cust-new-1",
      email: "existing-staff@example.com",
      full_name: "Existing Staff",
      account_status: "ACTIVE",
    });
    mockState.db.tables.user_roles.push({
      user_id: "cust-new-1",
      role: "WORKER",
    });

    const response = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "existing-staff@example.com",
          password: "StrongPassword123!",
          fullName: "Existing Staff",
          phoneNumber: "+919876543210",
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(
      mockState.db.tables.user_roles.find(
        (row) => row.user_id === "cust-new-1"
      )?.role
    ).toBe("WORKER");
    expect(
      mockState.db.tables.customer_profiles.some(
        (row) => row.user_id === "cust-new-1"
      )
    ).toBe(false);
  });

  it("fails closed when the OAuth role lookup returns a database error", async () => {
    mockState.db.queryErrors.user_roles = {
      message: "role lookup unavailable",
    };

    await expect(
      resolvePostAuthFlow(mockState.db as unknown as SupabaseClient, {
        user: makeGoogleUser("oauth-error-1", "client@example.com"),
        portal: "CUSTOMER",
        authMethod: "GOOGLE_OAUTH",
        aal: "aal1",
        hasVerifiedTotpFactor: false,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      })
    ).rejects.toThrow("Could not verify account role: role lookup unavailable");

    expect(
      mockState.db.tables.user_roles.some(
        (row) => row.user_id === "oauth-error-1"
      )
    ).toBe(false);
  });

  it("extends only opted-in customer sessions to 30 days", async () => {
    const now = Date.now();
    await registerActiveSession(mockState.db as unknown as SupabaseClient, {
      userId: "remembered-customer",
      portal: "CUSTOMER",
      aalLevel: "aal1",
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
      rememberCustomerSession: true,
      setCookie: false,
    });
    await registerActiveSession(mockState.db as unknown as SupabaseClient, {
      userId: "regular-customer",
      portal: "CUSTOMER",
      aalLevel: "aal1",
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
      rememberCustomerSession: false,
      setCookie: false,
    });

    const rememberedExpiry = new Date(
      mockState.db.tables.active_sessions.find(
        (row) => row.user_id === "remembered-customer"
      )?.expires_at as string
    ).getTime();
    const regularExpiry = new Date(
      mockState.db.tables.active_sessions.find(
        (row) => row.user_id === "regular-customer"
      )?.expires_at as string
    ).getTime();

    expect(rememberedExpiry - now).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
    expect(regularExpiry - now).toBeLessThan(24 * 60 * 60 * 1000);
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
      expect(outcome.redirectTo).toBe("/customer/dashboard");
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
        portal: "WORKER",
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

  it("redeems a pending Worker invitation for an existing customer account", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const email = "existing-customer@nexoradigital.studio";
    mockState.db.tables.user_roles.push({
      user_id: "existing-customer-1",
      role: "CUSTOMER",
    });
    const invite = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email,
      fullName: "Existing Customer",
      assignedRole: "WORKER",
    });
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("existing-customer-1", email),
      portal: "WORKER",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome).toMatchObject({
      allowed: true,
      role: "WORKER",
      redirectTo: "/worker",
    });
    expect(
      mockState.db.tables.user_roles.find(
        (row) => row.user_id === "existing-customer-1"
      )?.role
    ).toBe("WORKER");
    expect(
      mockState.db.tables.staff_invitations.find(
        (row) => row.id === invite.invitationId
      )?.status
    ).toBe("REDEEMED");
  });

  it("routes Finance invitations to Finance and requires staff MFA enrollment", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const email = "finance.staff@nexoradigital.studio";
    mockState.db.tables.user_roles.push({
      user_id: "finance-staff-1",
      role: "CUSTOMER",
    });
    const invite = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email,
      fullName: "Finance Staff",
      assignedRole: "FINANCE",
    });
    expect(invite.ok).toBe(true);

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("finance-staff-1", email),
      portal: "FINANCE",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome).toMatchObject({
      allowed: true,
      role: "FINANCE",
      redirectTo: "/auth/passkey/enroll?portal=FINANCE",
    });
    expect(
      mockState.db.tables.user_roles.find(
        (row) => row.user_id === "finance-staff-1"
      )?.role
    ).toBe("FINANCE");
  });

  it("routes an enrolled Finance user to passkey verification on sign-in", async () => {
    const userId = "finance-existing-1";
    const email = "finance.existing@nexoradigital.studio";
    mockState.db.tables.profiles.push({
      id: userId,
      email,
      account_status: "ACTIVE",
    });
    mockState.db.tables.user_roles.push({
      user_id: userId,
      role: "FINANCE",
    });
    mockState.db.tables.finance_passkeys.push({
      id: "finance-passkey-existing",
      user_id: userId,
      credential_id: "credential-existing",
    });

    const outcome = await resolvePostAuthFlow(
      mockState.db as unknown as SupabaseClient,
      {
        user: makeGoogleUser(userId, email),
        portal: "FINANCE",
        authMethod: "GOOGLE_OAUTH",
        aal: "aal1",
        hasVerifiedTotpFactor: false,
        ipAddress: "127.0.0.1",
        userAgent: "Vitest",
      }
    );

    expect(outcome).toMatchObject({
      allowed: true,
      role: "FINANCE",
      redirectTo: "/auth/passkey/verify?next=%2Ffinance",
    });
  });

  it("does not promote a customer account without a pending staff invitation", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    mockState.db.tables.user_roles.push({
      user_id: "existing-customer-2",
      role: "CUSTOMER",
    });

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("existing-customer-2", "customer@example.com"),
      portal: "WORKER",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome).toMatchObject({
      allowed: false,
      code: "STAFF_INVITE_REQUIRED",
      redirectTo: "/worker/login?reason=staff_invite_required",
    });
    expect(
      mockState.db.tables.user_roles.find(
        (row) => row.user_id === "existing-customer-2"
      )?.role
    ).toBe("CUSTOMER");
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

  it("denies customer accounts without an invitation from the consolidated Super Admin portal", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    await adminClient.from("user_roles").insert({
      user_id: "legacy-admin",
      role: "CUSTOMER",
    });

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("legacy-admin", SUPER_ADMIN_EMAIL),
      portal: "SUPER_ADMIN",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome.allowed).toBe(false);
    if (!outcome.allowed) {
      expect(outcome.code).toBe("STAFF_INVITE_REQUIRED");
    }
  });

  it("blocks existing Super Admin sessions for non-authorized emails", () => {
    const unauthorizedSuperAdmin = buildAuthContext({
      email: "old-super-admin@gmail.com",
      role: "SUPER_ADMIN",
      aal: "aal2",
    });

    const decision = evaluateAuthorization(unauthorizedSuperAdmin, {
      portal: "SUPER_ADMIN",
    });

    expect(decision.allowed).toBe(false);
    if (!decision.allowed) {
      expect(decision.code).toBe("FORBIDDEN_PORTAL");
    }
  });

  it("allows Finance users into the Finance portal and denies other roles", () => {
    const financeContext = buildAuthContext({
      role: "FINANCE",
      aal: "aal2",
      hasVerifiedTotpFactor: true,
      hasFinancePasskey: true,
    });
    const financeAccess = evaluateAuthorization(financeContext, {
      portal: "FINANCE",
      requiredPermission: "portal:finance",
    });
    expect(financeAccess.allowed).toBe(true);

    const financeWithoutPasskey = buildAuthContext({
      role: "FINANCE",
      aal: "aal2",
      hasFinancePasskey: false,
    });
    const enrollmentRequired = evaluateAuthorization(financeWithoutPasskey, {
      portal: "FINANCE",
      requiredPermission: "portal:finance",
    });
    expect(enrollmentRequired.allowed).toBe(false);
    if (!enrollmentRequired.allowed) {
      expect(enrollmentRequired.code).toBe("PASSKEY_ENROLLMENT_REQUIRED");
    }

    const workerContext = buildAuthContext({
      role: "WORKER",
      aal: "aal1",
    });
    const workerAccess = evaluateAuthorization(workerContext, {
      portal: "FINANCE",
      requiredPermission: "portal:finance",
    });
    expect(workerAccess.allowed).toBe(false);
    if (!workerAccess.allowed) {
      expect(workerAccess.code).toBe("FORBIDDEN_PORTAL");
    }

    vi.stubEnv("SUPER_ADMIN_EMAIL", SUPER_ADMIN_EMAIL);
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://mock.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "mock-anon-key");
    const superAdminFinanceAccess = evaluateAuthorization(
      buildAuthContext({
        email: SUPER_ADMIN_EMAIL,
        role: "SUPER_ADMIN",
        aal: "aal2",
      }),
      {
        portal: "FINANCE",
        requiredPermission: "portal:finance",
      }
    );
    expect(superAdminFinanceAccess.allowed).toBe(true);
  });

  it("rejects staff invitations with blank or whitespace-only employee names", async () => {
    const result = await createStaffInvitation(
      mockState.db as unknown as SupabaseClient,
      {
        actorId: "sa-1",
        actorRole: "SUPER_ADMIN",
        email: "worker@example.com",
        fullName: "   ",
        assignedRole: "WORKER",
      }
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe(
        "Employee name must be between 2 and 100 characters."
      );
    }
    expect(mockState.db.tables.staff_invitations).toHaveLength(0);
  });

  it("uses the current deployment origin for invite links when no canonical URL is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

    const result = await createStaffInvitation(
      mockState.db as unknown as SupabaseClient,
      {
        actorId: "sa-1",
        actorRole: "SUPER_ADMIN",
        email: "worker@example.com",
        fullName: "Worker Example",
        assignedRole: "WORKER",
        appUrl: "https://nexora-digital-studio-five.vercel.app",
      }
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(new URL(result.inviteUrl).origin).toBe(
        "https://nexora-digital-studio-five.vercel.app"
      );
    }
  });

  it("reissues an invitation with a fresh link and revokes the previous pending invite", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const params = {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN" as const,
      email: "worker@example.com",
      fullName: "Worker Example",
      assignedRole: "WORKER" as const,
    };

    const previous = await createStaffInvitation(adminClient, params);
    const replacement = await createStaffInvitation(adminClient, params);

    expect(previous.ok).toBe(true);
    expect(replacement.ok).toBe(true);
    if (!previous.ok || !replacement.ok) return;

    expect(replacement.invitationId).not.toBe(previous.invitationId);
    expect(replacement.inviteUrl).not.toBe(previous.inviteUrl);
    expect(
      mockState.db.tables.staff_invitations.find(
        (invitation) => invitation.id === previous.invitationId
      )?.status
    ).toBe("REVOKED");
    expect(
      mockState.db.tables.staff_invitations.find(
        (invitation) => invitation.id === replacement.invitationId
      )?.status
    ).toBe("PENDING");
    expect(
      mockState.db.tables.staff_invitations.some(
        (invitation) =>
          typeof invitation.token_hash === "string" &&
          replacement.inviteUrl.includes(invitation.token_hash)
      )
    ).toBe(false);
  });

  it("allows invited Workers into their portal without TOTP enrollment", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const email = "worker.lead@nexoradigital.studio";
    const invite = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email,
      fullName: "Worker Lead",
      assignedRole: "WORKER",
    });
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;

    const rawToken = new URL(invite.inviteUrl).searchParams.get("token")!;
    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("worker-lead-1", email),
      portal: "WORKER",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      inviteToken: rawToken,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome.allowed).toBe(true);
    if (outcome.allowed) {
      expect(outcome.role).toBe("WORKER");
      expect(outcome.redirectTo).toBe("/worker");
    }
  });

  it("activates an invited worker immediately without a separate account approval", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const email = "worker.ready@nexoradigital.studio";
    const invite = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email,
      fullName: "Ready Worker",
      assignedRole: "WORKER",
    });
    expect(invite.ok).toBe(true);
    if (!invite.ok) return;

    const rawToken = new URL(invite.inviteUrl).searchParams.get("token")!;
    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("worker-ready-1", email),
      portal: "WORKER",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      inviteToken: rawToken,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome).toMatchObject({
      allowed: true,
      role: "WORKER",
      redirectTo: "/worker",
    });
    expect(
      mockState.db.tables.profiles.find((profile) => profile.id === "worker-ready-1")
    ).toMatchObject({ account_status: "ACTIVE" });
    expect(
      mockState.db.tables.employee_profiles.find(
        (profile) => profile.user_id === "worker-ready-1"
      )
    ).toMatchObject({ employment_status: "ACTIVE" });
    expect(
      mockState.db.tables.staff_invitations.find(
        (staffInvite) => staffInvite.id === invite.invitationId
      )
    ).toMatchObject({ status: "REDEEMED" });
  });

  it("continues to require TOTP enrollment for Super Admin", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    mockState.db.tables.user_roles.push({
      user_id: "sa-1",
      role: "SUPER_ADMIN",
    });

    const outcome = await resolvePostAuthFlow(adminClient, {
      user: makeGoogleUser("sa-1", SUPER_ADMIN_EMAIL),
      portal: "SUPER_ADMIN",
      authMethod: "GOOGLE_OAUTH",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
      ipAddress: "127.0.0.1",
      userAgent: "Vitest",
    });

    expect(outcome.allowed).toBe(true);
    if (outcome.allowed) {
      expect(outcome.role).toBe("SUPER_ADMIN");
      expect(outcome.redirectTo).toBe(
        "/auth/mfa/enroll?portal=SUPER_ADMIN"
      );
    }
  });

  it("allows active Workers to access assigned work without TOTP", () => {
    const workerWithoutFactor = buildAuthContext({
      role: "WORKER",
      aal: "aal1",
      hasVerifiedTotpFactor: false,
    });
    const enrollment = evaluateAuthorization(workerWithoutFactor, {
      portal: "WORKER",
    });
    expect(enrollment).toMatchObject({ allowed: true });

    const workerAtAal1 = buildAuthContext({
      role: "WORKER",
      aal: "aal1",
      hasVerifiedTotpFactor: true,
    });
    const verification = evaluateAuthorization(workerAtAal1, {
      portal: "WORKER",
    });
    expect(verification).toMatchObject({ allowed: true });
  });

  it("rejects invalid OAuth callback safely", async () => {
    const { NextRequest } = await import("next/server");
    const req = new NextRequest(
      "http://localhost:3000/auth/callback?portal=ADMIN&error=access_denied"
    );
    const res = await callbackGet(req);
    expect(res.status).toBe(307);
    const redirectUrl = new URL(res.headers.get("location")!);
    expect(redirectUrl.pathname).toBe("/customer/login");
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

    // 3. Retrying the callback for the same user succeeds idempotently
    const retryRedeem = await redeemStaffInvitation(adminClient, {
      rawToken: token,
      userId: "worker-1",
      authenticatedEmail: "worker1@nexoradigital.studio",
      emailVerified: true,
    });
    expect(retryRedeem.ok).toBe(true);

    // 4. Reusing the redeemed token for another identity must fail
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

  it("reports a retryable failure when invite redemption fails but remains pending", async () => {
    const adminClient = mockState.db as unknown as SupabaseClient;
    const created = await createStaffInvitation(adminClient, {
      actorId: "sa-1",
      actorRole: "SUPER_ADMIN",
      email: "worker.retry@nexoradigital.studio",
      fullName: "Worker Retry",
      assignedRole: "WORKER",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const originalFrom = mockState.db.from.bind(mockState.db);
    const fromSpy = vi
      .spyOn(mockState.db, "from")
      .mockImplementation((table) => {
        const query = originalFrom(table);
        if (table !== "staff_invitations") return query;

        const originalUpdate = query.update.bind(query);
        const originalMaybeSingle = query.maybeSingle.bind(query);
        let updateStarted = false;
        query.update = (payload) => {
          updateStarted = true;
          return originalUpdate(payload);
        };
        query.maybeSingle = async () => {
          if (updateStarted) {
            updateStarted = false;
            return { data: null, error: { message: "simulated write failure" } };
          }
          return originalMaybeSingle();
        };
        return query;
      });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const redemption = await redeemStaffInvitation(adminClient, {
        rawToken: new URL(created.inviteUrl).searchParams.get("token")!,
        userId: "worker-retry",
        authenticatedEmail: "worker.retry@nexoradigital.studio",
        emailVerified: true,
      });

      expect(redemption).toMatchObject({
        ok: false,
        code: "INVITATION_REDEMPTION_FAILED",
      });
      expect(
        mockState.db.tables.staff_invitations.find(
          (invitation) => invitation.id === created.invitationId
        )?.status
      ).toBe("PENDING");
      expect(errorSpy).toHaveBeenCalledWith(
        "Staff invitation redemption did not complete.",
        expect.objectContaining({ error: "simulated write failure" })
      );
    } finally {
      fromSpy.mockRestore();
      errorSpy.mockRestore();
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
