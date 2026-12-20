import { getPublicEnv } from "@/lib/public-env";

export function getSupabasePublicKey(): string | undefined {
  const env = getPublicEnv();
  return (
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );
}
