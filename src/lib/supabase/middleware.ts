import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  PORTAL_CONFIG,
  isAuthorizedSuperAdminEmail,
  isStaffRole,
} from "@/lib/auth/constants";
import { getSupabasePublicKey } from "@/lib/supabase/config";
import type { AppRole, PortalType } from "@/lib/types/auth";

const PORTAL_PREFIXES: Array<{ prefix: string; portal: PortalType }> = [
  { prefix: "/super-admin", portal: "SUPER_ADMIN" },
  { prefix: "/admin", portal: "ADMIN" },
  { prefix: "/finance", portal: "FINANCE" },
  { prefix: "/hr", portal: "HR" },
  { prefix: "/worker", portal: "WORKER" },
  { prefix: "/customer", portal: "CUSTOMER" },
];

const PUBLIC_AUTH_PATHS = [
  "/super-admin/login",
  "/admin/login",
  "/finance/login",
  "/hr/login",
  "/worker/login",
  "/customer/login",
  "/customer/register",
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

export async function updateSessionAndEnforcePortals(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = getSupabasePublicKey();
  if (!url || !anonKey) {
    return supabaseResponse;
  }

  const isSecure =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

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
            httpOnly: options?.httpOnly ?? true,
            secure: isSecure,
            sameSite: "lax",
            path: "/",
          })
        );
      },
    },
  });

  const { pathname } = request.nextUrl;

  // Always verify user server-side with Supabase Auth (never trust getSession alone)
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isPublicPath(pathname)) {
    return supabaseResponse;
  }

  const portal = resolvePortalFromPath(pathname);
  const isProtectedSettingsOrMfa =
    pathname.startsWith("/auth/mfa") || pathname.startsWith("/settings");

  if (!portal && !isProtectedSettingsOrMfa) {
    return supabaseResponse;
  }

  // Unauthenticated access to protected portal/settings -> redirect to portal login
  if (!user) {
    const loginPath = portal ? PORTAL_CONFIG[portal].loginPath : "/customer/login";
    const redirectUrl = new URL(loginPath, request.url);
    redirectUrl.searchParams.set("reason", "auth_required");
    return NextResponse.redirect(redirectUrl);
  }

  // Allow MFA routes once authenticated at AAL1
  if (pathname.startsWith("/auth/mfa")) {
    return supabaseResponse;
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

  const verifiedTotpFactors = (factorsData?.totp ?? []).filter(
    (f) => f.status === "verified"
  );
  const currentAal = aalData?.currentLevel ?? "aal1";

  // Mandatory MFA enforcement for ALL staff roles
  if (isStaffRole(role)) {
    if (profileRow?.require_mfa_reset || verifiedTotpFactors.length === 0) {
      const enrollUrl = new URL("/auth/mfa/enroll", request.url);
      enrollUrl.searchParams.set("portal", portal ?? "ADMIN");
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
