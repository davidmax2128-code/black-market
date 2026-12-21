import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import {
  getAppUrl,
  getAllowedOrigins,
  isAllowedOrigin,
  sanitizeRedirectPath,
} from "@/lib/auth/security-utils";
import {
  CUSTOMER_REMEMBER_COOKIE,
  CUSTOMER_REMEMBER_MAX_AGE_SECONDS,
} from "@/lib/auth/constants";
import { getOptionalEnv } from "@/lib/env";

const oauthSchema = z.object({
  portal: z.enum([
    "SUPER_ADMIN",
    "FINANCE",
    "WORKER",
    "CUSTOMER",
  ]),
  inviteToken: z.string().optional(),
  next: z.string().optional(),
  rememberMe: z.boolean().optional().default(false),
});

/**
 * Initiates genuine Google OAuth PKCE flow with strictly allowlisted callback URL
 * and explicit PKCE code_verifier cookie propagation on the response.
 */
export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const env = getOptionalEnv();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey =
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (
    !supabaseUrl ||
    !supabaseAnonKey ||
    supabaseUrl.includes("YOUR_PROJECT_REF")
  ) {
    return NextResponse.json(
      {
        error:
          "Google OAuth is not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and a Supabase publishable key in the deployment environment, then enable the Google provider in Supabase Auth.",
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = oauthSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid OAuth portal request." },
      { status: 400 }
    );
  }

  const requestUrl = new URL(request.url);
  const allowedOrigins = getAllowedOrigins();
  const baseUrl = allowedOrigins.includes(requestUrl.origin)
    ? requestUrl.origin
    : getAppUrl(requestUrl.origin);

  const callbackUrl = new URL(
    parsed.data.portal === "CUSTOMER"
      ? "/customer/auth/callback"
      : "/auth/callback",
    baseUrl
  );
  callbackUrl.searchParams.set("portal", parsed.data.portal);
  if (parsed.data.portal === "CUSTOMER" && parsed.data.rememberMe) {
    callbackUrl.searchParams.set("remember", "1");
  }

  if (parsed.data.next) {
    callbackUrl.searchParams.set(
      "next",
      sanitizeRedirectPath(
        parsed.data.next,
        `/${parsed.data.portal.toLowerCase()}`
      )
    );
  }

  if (parsed.data.inviteToken) {
    callbackUrl.searchParams.set("invite", parsed.data.inviteToken);
  }

  const cookieStore = await cookies();
  const pendingCookies: Array<{
    name: string;
    value: string;
    options: CookieOptions;
  }> = [];

  const isSecure =
    requestUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      flowType: "pkce",
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options: CookieOptions;
        }>
      ) {
        pendingCookies.push(...cookiesToSet);
      },
    },
  });

  // Clear an existing Supabase login so Google prompts for the invited account
  // instead of silently reusing the wrong identity.
  await supabase.auth.signOut({ scope: "local" });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString(),
      skipBrowserRedirect: true,
      queryParams: {
        access_type: "offline",
        prompt: "select_account",
      },
    },
  });

  if (error || !data?.url) {
    return apiErrorResponse(
      error ?? new Error("Google OAuth returned no authorization URL."),
      "api/auth/oauth"
    );
  }

  const response = NextResponse.json({ url: data.url });
  if (parsed.data.portal === "CUSTOMER") {
    response.cookies.set(
      CUSTOMER_REMEMBER_COOKIE,
      parsed.data.rememberMe ? "1" : "0",
      {
        httpOnly: true,
        secure: isSecure,
        sameSite: "lax",
        path: "/",
        ...(parsed.data.rememberMe
          ? { maxAge: CUSTOMER_REMEMBER_MAX_AGE_SECONDS }
          : {}),
      }
    );
  } else {
    response.cookies.delete(CUSTOMER_REMEMBER_COOKIE);
  }
  for (const { name, value, options } of pendingCookies) {
    response.cookies.set(name, value, {
      ...options,
      httpOnly: options?.httpOnly ?? false,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
    });
  }

  return response;
}
