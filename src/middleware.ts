import type { NextRequest } from "next/server";
import { NextRequest as RequestWithHeaders } from "next/server";
import { updateSessionAndEnforcePortals } from "@/lib/supabase/middleware";
import { getOptionalEnv } from "@/lib/env";

function contentSecurityPolicy(nonce: string): string {
  const env = getOptionalEnv();
  const supabaseOrigin = env.NEXT_PUBLIC_SUPABASE_URL
    ? new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin
    : "https://*.supabase.co";
  const supabaseRealtimeOrigin = supabaseOrigin.replace(/^https:/, "wss:");
  const developmentScriptSource =
    env.NODE_ENV === "development" ? " 'unsafe-eval'" : "";

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://accounts.google.com${developmentScriptSource}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `img-src 'self' data: blob: ${supabaseOrigin} https://*.supabase.co https://*.googleusercontent.com`,
    `connect-src 'self' ${supabaseOrigin} ${supabaseRealtimeOrigin} wss://*.supabase.co https://accounts.google.com https://oauth2.googleapis.com`,
    `frame-src 'self' ${supabaseOrigin} https://accounts.google.com`,
    `form-action 'self' ${supabaseOrigin} https://accounts.google.com`,
    "font-src 'self' data: https://fonts.gstatic.com",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

export async function middleware(request: NextRequest) {
  const nonceBytes = new Uint8Array(18);
  crypto.getRandomValues(nonceBytes);
  const nonce = btoa(String.fromCharCode(...nonceBytes));
  const policy = contentSecurityPolicy(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", policy);
  requestHeaders.set("x-nonce", nonce);

  const requestWithNonce = new RequestWithHeaders(request, {
    headers: requestHeaders,
  });
  const response = await updateSessionAndEnforcePortals(requestWithNonce);
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set(
    "Cache-Control",
    "private, no-store, max-age=0, must-revalidate"
  );
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
