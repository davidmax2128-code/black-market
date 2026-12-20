import { NextResponse, type NextRequest } from "next/server";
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
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PortalType } from "@/lib/types/auth";

const VALID_PORTALS: readonly PortalType[] = [
  "SUPER_ADMIN",
  "ADMIN",
  "FINANCE",
  "WORKER",
  "CUSTOMER",
];

function parsePortal(raw: string | null): PortalType {
  const upper = raw?.toUpperCase() as PortalType | undefined;
  return upper && VALID_PORTALS.includes(upper) ? upper : "CUSTOMER";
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

  const supabase = await createSupabaseServerClient({
    rememberCustomerSession:
      portal === "CUSTOMER" ? rememberCustomerSession : undefined,
  });
  const { data: exchangeData, error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);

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

    return NextResponse.redirect(
      new URL(`${loginFallback}?reason=invalid_oauth_callback`, appBase)
    );
  }

  const [{ data: aalData }, { data: factorsData }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);

  const verifiedFactors = (factorsData?.totp ?? []).filter(
    (f) => f.status === "verified"
  );

  const adminClient = createSupabaseAdminClient();
  const outcome = await resolvePostAuthFlow(adminClient, {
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

  if (!outcome.allowed) {
    // Ensure denied users do not retain an active auth cookie
    await supabase.auth.signOut();
    return NextResponse.redirect(new URL(outcome.redirectTo, appBase));
  }

  const response = NextResponse.redirect(new URL(outcome.redirectTo, appBase));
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
