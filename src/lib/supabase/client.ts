"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicKey } from "@/lib/supabase/config";
import { getPublicEnv } from "@/lib/public-env";

export function createSupabaseBrowserClient() {
  const { NEXT_PUBLIC_SUPABASE_URL: url } = getPublicEnv();
  const anonKey = getSupabasePublicKey();

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY environment variables."
    );
  }

  return createBrowserClient(url, anonKey);
}
