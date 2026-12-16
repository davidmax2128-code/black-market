import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { getOptionalEnv } from "@/lib/env";

export type FinancePasskeyChallengeType = "REGISTRATION" | "AUTHENTICATION";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isRegistrationResponse(
  value: unknown
): value is RegistrationResponseJSON {
  if (!isRecord(value) || !isRecord(value.response)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.rawId === "string" &&
    value.type === "public-key" &&
    isRecord(value.clientExtensionResults) &&
    typeof value.response.clientDataJSON === "string" &&
    typeof value.response.attestationObject === "string"
  );
}

export function isAuthenticationResponse(
  value: unknown
): value is AuthenticationResponseJSON {
  if (!isRecord(value) || !isRecord(value.response)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.rawId === "string" &&
    value.type === "public-key" &&
    isRecord(value.clientExtensionResults) &&
    typeof value.response.clientDataJSON === "string" &&
    typeof value.response.authenticatorData === "string" &&
    typeof value.response.signature === "string" &&
    (value.response.userHandle === undefined ||
      value.response.userHandle === null ||
      typeof value.response.userHandle === "string")
  );
}

export function getPasskeyRelyingParty() {
  const env = getOptionalEnv();
  const configuredOrigin =
    env.NEXT_PUBLIC_APP_URL ||
    env.NEXT_PUBLIC_SITE_URL ||
    (env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`
      : env.VERCEL_URL
        ? `https://${env.VERCEL_URL}`
        : "http://localhost:3000");
  const url = new URL(configuredOrigin);

  if (
    env.NODE_ENV === "production" &&
    url.protocol !== "https:"
  ) {
    throw new Error("Finance passkeys require an HTTPS application origin.");
  }

  return {
    rpID: url.hostname,
    rpName: "Black Market Digital Studio",
    origin: url.origin,
  };
}

export async function saveFinancePasskeyChallenge(
  adminClient: SupabaseClient,
  params: {
    userId: string;
    type: FinancePasskeyChallengeType;
    challenge: string;
  }
): Promise<void> {
  const { error } = await adminClient
    .from("finance_passkey_challenges")
    .upsert(
      {
        user_id: params.userId,
        challenge_type: params.type,
        challenge: params.challenge,
        expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      },
      { onConflict: "user_id,challenge_type" }
    );

  if (error) {
    throw new Error(`Could not save Finance passkey challenge: ${error.message}`);
  }
}

export async function consumeFinancePasskeyChallenge(
  adminClient: SupabaseClient,
  params: {
    userId: string;
    type: FinancePasskeyChallengeType;
  }
): Promise<string | null> {
  const { data, error } = await adminClient
    .from("finance_passkey_challenges")
    .delete()
    .eq("user_id", params.userId)
    .eq("challenge_type", params.type)
    .gt("expires_at", new Date().toISOString())
    .select("challenge")
    .maybeSingle();

  if (error) {
    throw new Error(`Could not consume Finance passkey challenge: ${error.message}`);
  }

  return data?.challenge ?? null;
}
