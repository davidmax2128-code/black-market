import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import {
  CUSTOMER_REMEMBER_COOKIE,
  CUSTOMER_REMEMBER_MAX_AGE_SECONDS,
  PORTAL_CONFIG,
} from "@/lib/auth/constants";
import { recordLoginEvent } from "@/lib/auth/audit";
import { resolvePostAuthFlow } from "@/lib/auth/oauth";
import {
  getAppUrl,
  getClientMetadata,
  sanitizeRedirectPath,
} from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getOptionalEnv } from "@/lib/env";
import type { PortalType } from "@/lib/types/auth";

const VALID_PORTALS: readonly PortalType[] = [
  "SUPER_ADMIN",
  "FINANCE",
  "WORKER",
  "CUSTOMER",
];

function parsePortal(raw: string | null): PortalType {
  const upper = raw?.toUpperCase() as PortalType | undefined;
  return upper && VALID_PORTALS.includes(upper) ? upper : "CUSTOMER";
}

type PendingCookie = {
  name: string;
  value: string;
  options: CookieOptions;
};

function redirectWithCookies(
  location: string,
  pendingCookies: PendingCookie[],
  isSecure: boolean,
  rememberCustomerSession?: boolean
) {
  const response = NextResponse.redirect(location);
  pendingCookies.forEach(({ name, value, options }) =>
    response.cookies.set(name, value, {
      ...options,
      httpOnly: options.httpOnly ?? true,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      ...(rememberCustomerSession !== undefined
        ? {
            maxAge: rememberCustomerSession
              ? CUSTOMER_REMEMBER_MAX_AGE_SECONDS
              : undefined,
          }
        : {}),
    })
  );
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error");
  const portal = parsePortal(searchParams.get("portal"));
  const inviteToken = searchParams.get("invite");
  const requestedNext = searchParams.get("next");
  const rememberCustomerSession =
    portal === "CUSTOMER" && searchParams.get("remember") === "1";
  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const appBase = getAppUrl(request.nextUrl.origin);

  const loginFallback = PORTAL_CONFIG[portal].loginPath;

  if (oauthError || !code) {
    const reason =
      oauthError === "access_denied"
        ? "oauth_denied"
        : oauthError
          ? "oauth_provider_error"
          : "invalid_oauth_callback";

    return NextResponse.redirect(
      new URL(
        `${loginFallback}?reason=${reason}`,
        appBase
      )
    );
  }

  const env = getOptionalEnv();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.redirect(
      new URL(`${loginFallback}?reason=auth_unavailable`, appBase)
    );
  }

  const pendingCookies: PendingCookie[] = [];
  const isSecure =
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    auth: { flowType: "pkce" },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: PendingCookie[]) {
        pendingCookies.push(...cookiesToSet);
      },
    },
  });
  let exchangeData;
  let exchangeError;
  try {
    const exchange = await supabase.auth.exchangeCodeForSession(code);
    exchangeData = exchange.data;
    exchangeError = exchange.error;
  } catch {
    exchangeError = new Error("PKCE_EXCHANGE_FAILED");
  }

  if (exchangeError || !exchangeData?.user) {
    try {
      const adminClient = createSupabaseAdminClient();
      await recordLoginEvent(adminClient, {
        email: "unknown",
        portal,
        authMethod: "GOOGLE_OAUTH",
        success: false,
        failureReason: exchangeError?.message ?? "PKCE_EXCHANGE_FAILED",
        ipAddress,
        userAgent,
      });
    } catch {
      // Ignore logging error when env vars are unconfigured
    }

    return redirectWithCookies(
      new URL(`${loginFallback}?reason=invalid_oauth_callback`, appBase).toString(),
      pendingCookies,
      isSecure,
      portal === "CUSTOMER" ? rememberCustomerSession : undefined
    );
  }

  const [{ data: aalData }, { data: factorsData }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const verifiedFactors = (factorsData?.totp ?? []).filter(
    (f) => f.status === "verified"
  );

  let adminClient;
  let outcome;
  try {
    adminClient = createSupabaseAdminClient();
    outcome = await resolvePostAuthFlow(adminClient, {
      user: exchangeData.user,
      portal,
      authMethod: "GOOGLE_OAUTH",
      aal: aalData?.currentLevel === "aal2" ? "aal2" : "aal1",
      hasVerifiedTotpFactor: verifiedFactors.length > 0,
      inviteToken,
      requestedNext: sanitizeRedirectPath(
        requestedNext,
        PORTAL_CONFIG[portal].dashboardPath
      ),
      rememberCustomerSession,
      ipAddress,
      userAgent,
    });
  } catch {
    return redirectWithCookies(
      new URL(`${loginFallback}?reason=auth_unavailable`, appBase).toString(),
      pendingCookies,
      isSecure,
      portal === "CUSTOMER" ? rememberCustomerSession : undefined
    );
  }

  if (!outcome.allowed) {
    // Ensure denied users do not retain an active auth cookie
    await supabase.auth.signOut();
    return redirectWithCookies(
      new URL(outcome.redirectTo, appBase).toString(),
      pendingCookies,
      isSecure,
      portal === "CUSTOMER" ? rememberCustomerSession : undefined
    );
  }

  const response = redirectWithCookies(
    new URL(outcome.redirectTo, appBase).toString(),
    pendingCookies,
    isSecure,
    portal === "CUSTOMER" ? rememberCustomerSession : undefined
  );
  if (portal === "CUSTOMER") {
    response.cookies.set(
      CUSTOMER_REMEMBER_COOKIE,
      rememberCustomerSession ? "1" : "0",
      {
        httpOnly: true,
        secure: appBase.startsWith("https://"),
        sameSite: "lax",
        path: "/",
        ...(rememberCustomerSession
          ? { maxAge: CUSTOMER_REMEMBER_MAX_AGE_SECONDS }
          : {}),
      }
    );
  } else {
    response.cookies.delete(CUSTOMER_REMEMBER_COOKIE);
  }
  return response;
}
