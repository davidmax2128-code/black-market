import crypto from "node:crypto";
import { ALLOWED_REDIRECT_PREFIXES } from "@/lib/auth/constants";

/**
 * Generates SHA-256 hex digest for storing tokens, recovery codes, and session identifiers safely.
 */
export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Generates a cryptographically strong URL-safe token.
 */
export function generateSecureToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString("base64url");
}

/**
 * Generates high-entropy single-use recovery codes (plaintext shown once; only hashes persisted).
 */
export function generateRecoveryCodes(count = 10): {
  plaintextCodes: string[];
  hashedCodes: string[];
} {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const plaintextCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(12);
    let raw = "";
    for (let j = 0; j < 12; j++) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    const formatted = `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
    plaintextCodes.push(formatted);
    hashedCodes.push(sha256Hex(normalizeRecoveryCode(formatted)));
  }

  return { plaintextCodes, hashedCodes };
}

export function normalizeRecoveryCode(code: string): string {
  return code.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

/**
 * Strict open-redirect prevention.
 * Rejects protocol-relative URLs, external URLs, backslashes, and unallowlisted paths.
 */
export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/customer"
): string {
  if (!candidate || typeof candidate !== "string") {
    return fallback;
  }

  const trimmed = candidate.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.includes("\r") ||
    trimmed.includes("\n") ||
    trimmed.toLowerCase().includes("javascript:") ||
    trimmed.toLowerCase().includes("data:")
  ) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, "https://nexora.local");
    if (parsed.origin !== "https://nexora.local") {
      return fallback;
    }

    const pathname = parsed.pathname;
    const isAllowed =
      pathname === "/" ||
      ALLOWED_REDIRECT_PREFIXES.some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
      );

    if (!isAllowed) {
      return fallback;
    }

    return `${pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}

/**
 * Validates Origin/Referer against allowlisted origins to mitigate CSRF on state-changing API calls.
 */
export function getAllowedOrigins(): string[] {
  const appUrls = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.NEXT_PUBLIC_SITE_URL,
  ].filter((url): url is string => Boolean(url?.trim()));
  const extra = (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  if (appUrls.length === 0) {
    appUrls.push("http://localhost:3000");
  }

  const set = new Set<string>();
  for (const raw of [...appUrls, ...extra]) {
    try {
      set.add(new URL(raw.trim()).origin);
    } catch {
      // Ignore malformed origin config
    }
  }
  return Array.from(set);
}

export function getAppUrl(fallback = "http://localhost:3000"): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    fallback
  ).replace(/\/$/, "");
}

export function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) {
    // Non-browser API clients or same-origin SSR calls without Origin header
    return true;
  }
  const allowed = getAllowedOrigins();
  return allowed.includes(origin);
}

/**
 * Sliding-window in-memory brute-force protection for auth & MFA endpoints.
 */
const rateLimitStore = new Map<string, number[]>();

export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const timestamps = (rateLimitStore.get(key) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    rateLimitStore.set(key, timestamps);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  timestamps.push(now);
  rateLimitStore.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitForTests(): void {
  rateLimitStore.clear();
}

export function getClientMetadata(headersList: {
  get(name: string): string | null;
}): { ipAddress: string; userAgent: string } {
  const forwarded = headersList.get("x-forwarded-for");
  const ipAddress =
    forwarded?.split(",")[0]?.trim() ||
    headersList.get("x-real-ip") ||
    "127.0.0.1";
  const userAgent = (headersList.get("user-agent") ?? "Unknown").slice(0, 300);
  return { ipAddress, userAgent };
}
