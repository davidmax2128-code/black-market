import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getAppUrl } from "@/lib/auth/security-utils";
import { getSupabasePublicKey } from "@/lib/supabase/config";

export async function createSupabaseServerClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = getSupabasePublicKey();

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables."
    );
  }

  const cookieStore = await cookies();
  const isSecure =
    getAppUrl("").startsWith("https://") &&
    process.env.NODE_ENV === "production";

  return createServerClient(url, anonKey, {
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
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, {
              ...options,
              httpOnly: options?.httpOnly ?? true,
              secure: isSecure,
              sameSite: "lax",
              path: "/",
            });
          });
        } catch {
          // Called inside a Server Component where setting cookies is handled by middleware
        }
      },
    },
  });
}
