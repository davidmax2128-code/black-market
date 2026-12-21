import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  CUSTOMER_REMEMBER_COOKIE,
  CUSTOMER_REMEMBER_MAX_AGE_SECONDS,
  PORTAL_CONFIG,
  ROLE_TO_DEFAULT_PORTAL,
  isStaffRole,
} from "@/lib/auth/constants";
import { isAuthorizedSuperAdminEmail } from "@/lib/auth/super-admin";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabasePublicKey } from "@/lib/supabase/config";
import { getOptionalEnv } from "@/lib/env";
import type { AppRole, PortalType } from "@/lib/types/auth";

const NEXORA_SESSION_COOKIE = "nexora_sid";

const PORTAL_PREFIXES: Array<{ prefix: string; portal: PortalType }> = [
  { prefix: "/super-admin", portal: "SUPER_ADMIN" },
  { prefix: "/admin", portal: "SUPER_ADMIN" },
  { prefix: "/finance", portal: "FINANCE" },
  { prefix: "/worker", portal: "WORKER" },
  { prefix: "/customer", portal: "CUSTOMER" },
];

const PUBLIC_AUTH_PATHS = [
  "/super-admin/login",
  "/admin/login",
  "/finance/login",
  "/worker/login",
  "/customer/login",
  "/customer/register",
  "/customer/forgot-password",
  "/customer/reset-password",
  "/customer/verify-email",
  "/customer/auth/callback",
  "/auth/callback",
  "/auth/invite",
  "/auth/forgot-password",
  "/auth/reset-password",
];

function isPublicPath(pathname: string): boolean {
  if (pathname === "/") return true;
  if (pathname.startsWith("/api/auth/")) return true;
  return PUBLIC_AUTH_PATHS.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
}

function resolvePortalFromPath(pathname: string): PortalType | null {
  for (const item of PORTAL_PREFIXES) {
    if (pathname === item.prefix || pathname.startsWith(`${item.prefix}/`)) {
      return item.portal;
    }
  }
  return null;
}

async function hashSessionTokenForEdge(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function updateSessionAndEnforcePortals(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { pathname } = request.nextUrl;

  const url = getOptionalEnv().NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = getSupabasePublicKey();
  if (!url || !anonKey) {
    return supabaseResponse;
  }

  const isSecure =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  const customerRememberPreference = request.cookies.get(
    CUSTOMER_REMEMBER_COOKIE
  );

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>
      ) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, {
            ...options,
            ...(customerRememberPreference
              ? {
                  maxAge:
                    customerRememberPreference.value === "1"
                      ? CUSTOMER_REMEMBER_MAX_AGE_SECONDS
                      : undefined,
                }
              : {}),
            httpOnly: options?.httpOnly ?? true,
            secure: isSecure,
            sameSite: "lax",
            path: "/",
          })
        );
      },
    },
  });

  // Always verify user server-side with Supabase Auth (never trust getSession alone)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isPublicPath(pathname)) {
    return supabaseResponse;
  }

  const portal = resolvePortalFromPath(pathname);
  const isProtectedSettingsOrMfa =
    pathname.startsWith("/auth/mfa") ||
    pathname.startsWith("/auth/passkey") ||
    pathname.startsWith("/settings");

  if (!portal && !isProtectedSettingsOrMfa) {
    return supabaseResponse;
  }

  // Unauthenticated access to protected portal/settings -> redirect to portal login
  if (!user) {
    const loginPath = portal
      ? PORTAL_CONFIG[portal].loginPath
      : pathname.startsWith("/auth/passkey")
        ? PORTAL_CONFIG.FINANCE.loginPath
        : "/customer/login";
    const redirectUrl = new URL(loginPath, request.url);
    redirectUrl.searchParams.set("reason", "auth_required");
    return NextResponse.redirect(redirectUrl);
  }

  // Fetch authoritative role and account status
  const [{ data: roleRow }, { data: profileRow }, { data: aalData }, { data: factorsData }] =
    await Promise.all([
      supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("account_status, require_mfa_reset, require_account_recovery")
        .eq("id", user.id)
        .maybeSingle(),
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      supabase.auth.mfa.listFactors(),
    ]);

  const role = (roleRow?.role as AppRole | undefined) ?? "CUSTOMER";
  const accountStatus = profileRow?.account_status ?? "ACTIVE";

  if (
    role === "SUPER_ADMIN" &&
    !isAuthorizedSuperAdminEmail(user.email ?? "")
  ) {
    const deniedUrl = new URL(
      `${PORTAL_CONFIG.SUPER_ADMIN.loginPath}?reason=super_admin_email_not_allowed`,
      request.url
    );
    return NextResponse.redirect(deniedUrl);
  }

  if (accountStatus === "SUSPENDED" || accountStatus === "DEACTIVATED") {
    const loginPath = portal ? PORTAL_CONFIG[portal].loginPath : "/customer/login";
    const suspendedUrl = new URL(loginPath, request.url);
    suspendedUrl.searchParams.set("reason", "account_suspended");
    return NextResponse.redirect(suspendedUrl);
  }

  if (role === "WORKER") {
    const { data: isActiveWorker, error: workerStatusError } =
      await supabase.rpc("is_active_worker");
    if (workerStatusError) {
      return NextResponse.json(
        { error: "Unable to verify Worker employment status." },
        { status: 500 }
      );
    }
    if (isActiveWorker !== true) {
      const inactiveUrl = new URL(PORTAL_CONFIG.WORKER.loginPath, request.url);
      inactiveUrl.searchParams.set("reason", "account_inactive");
      return NextResponse.redirect(inactiveUrl);
    }
  }

  if (pathname.startsWith("/auth/mfa")) {
    if (role === "WORKER") {
      return NextResponse.redirect(
        new URL(PORTAL_CONFIG.WORKER.dashboardPath, request.url)
      );
    }
    if (role === "FINANCE") {
      const { data: passkey, error: passkeyError } = await supabase
        .from("finance_passkeys")
        .select("id")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (passkeyError) {
        return NextResponse.json(
          { error: "Unable to verify Finance passkey enrollment." },
          { status: 500 }
        );
      }

      const passkeyUrl = passkey
        ? new URL("/auth/passkey/verify", request.url)
        : new URL("/auth/passkey/enroll", request.url);
      if (passkey) {
        passkeyUrl.searchParams.set("next", "/finance");
      } else {
        passkeyUrl.searchParams.set("portal", "FINANCE");
      }
      return NextResponse.redirect(passkeyUrl);
    }
    return supabaseResponse;
  }

  const isFinancePasskeyRoute = pathname.startsWith("/auth/passkey/");
  if (isFinancePasskeyRoute && role !== "FINANCE") {
    const defaultPortal = ROLE_TO_DEFAULT_PORTAL[role];
    return NextResponse.redirect(
      new URL(PORTAL_CONFIG[defaultPortal].dashboardPath, request.url)
    );
  }

  if (role === "FINANCE" && !isFinancePasskeyRoute) {
    const { data: passkey, error: passkeyError } = await supabase
      .from("finance_passkeys")
      .select("id")
      .eq("user_id", user.id)
      .limit(1)
      .maybeSingle();

    if (passkeyError) {
      return NextResponse.json(
        { error: "Unable to verify Finance passkey enrollment." },
        { status: 500 }
      );
    }

    if (!passkey) {
      return NextResponse.redirect(
        new URL("/auth/passkey/enroll?portal=FINANCE", request.url)
      );
    }

    const rawSessionToken = request.cookies.get(NEXORA_SESSION_COOKIE)?.value;
    let passkeyVerified = false;
    if (rawSessionToken) {
      const sessionTokenHash = await hashSessionTokenForEdge(rawSessionToken);
      const { data: session, error: sessionError } = await createSupabaseAdminClient()
        .from("active_sessions")
        .select("aal_level, passkey_verified_at")
        .eq("session_token_hash", sessionTokenHash)
        .eq("user_id", user.id)
        .eq("portal", "FINANCE")
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .gt("idle_timeout_at", new Date().toISOString())
        .maybeSingle();

      if (sessionError) {
        return NextResponse.json(
          { error: "Unable to verify Finance session assurance." },
          { status: 500 }
        );
      }

      passkeyVerified =
        session?.aal_level === "aal2" &&
        Boolean(session.passkey_verified_at);
    }

    if (!passkeyVerified) {
      const verifyUrl = new URL("/auth/passkey/verify", request.url);
      verifyUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(verifyUrl);
    }
  } else if (
    isStaffRole(role) &&
    role !== "WORKER" &&
    role !== "FINANCE"
  ) {
    const verifiedTotpFactors = (factorsData?.totp ?? []).filter(
      (f) => f.status === "verified"
    );
    const currentAal = aalData?.currentLevel ?? "aal1";
    const mfaPortal =
      role === "SUPER_ADMIN" ? "SUPER_ADMIN" : ROLE_TO_DEFAULT_PORTAL[role];
    if (profileRow?.require_mfa_reset || verifiedTotpFactors.length === 0) {
      const enrollUrl = new URL("/auth/mfa/enroll", request.url);
      enrollUrl.searchParams.set("portal", mfaPortal);
      return NextResponse.redirect(enrollUrl);
    }
    if (currentAal !== "aal2") {
      const verifyUrl = new URL("/auth/mfa/verify", request.url);
      verifyUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(verifyUrl);
    }
  }

  // Portal authorization check
  if (portal) {
    const allowedRoles = PORTAL_CONFIG[portal].allowedRoles;
    if (!allowedRoles.includes(role)) {
      const loginUrl = new URL(PORTAL_CONFIG[portal].loginPath, request.url);
      loginUrl.searchParams.set("reason", "forbidden_portal");
      return NextResponse.redirect(loginUrl);
    }

    // /admin/security is strictly SUPER_ADMIN only
    if (pathname.startsWith("/admin/security") && role !== "SUPER_ADMIN") {
      const adminUrl = new URL("/admin", request.url);
      adminUrl.searchParams.set("error", "super_admin_only");
      return NextResponse.redirect(adminUrl);
    }
  }

  return supabaseResponse;
}
