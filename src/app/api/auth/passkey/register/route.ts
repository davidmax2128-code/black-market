import { NextResponse } from "next/server";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  consumeFinancePasskeyChallenge,
  getPasskeyRelyingParty,
  isRegistrationResponse,
  saveFinancePasskeyChallenge,
} from "@/lib/auth/passkeys";
import {
  checkRateLimit,
  getClientMetadata,
  isAllowedOrigin,
} from "@/lib/auth/security-utils";
import { getAuthContext, isRecentMfaVerified } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("options") }),
  z.object({
    action: z.literal("verify"),
    response: z.unknown(),
    displayName: z.string().trim().min(1).max(60).optional(),
  }),
]);

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected." },
      { status: 403 }
    );
  }

  const { context } = await getAuthContext();
  if (!context) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (context.role !== "FINANCE") {
    return NextResponse.json(
      { error: "Finance passkeys are available only to Finance users." },
      { status: 403 }
    );
  }
  if (
    context.hasFinancePasskey &&
    !isRecentMfaVerified(context.mfaVerifiedAt)
  ) {
    return NextResponse.json(
      { error: "Verify your current Finance passkey before adding another." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Finance passkey request." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { rpID, rpName, origin } = getPasskeyRelyingParty();

  if (parsed.data.action === "options") {
    const { ipAddress } = getClientMetadata(request.headers);
    const rateLimit = await checkRateLimit(
      `finance-passkey-register:${context.userId}:${ipAddress}`,
      8,
      5 * 60 * 1000
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many passkey setup attempts. Wait before trying again." },
        { status: 429 }
      );
    }

    const { data: existingPasskeys, error } = await adminClient
      .from("finance_passkeys")
      .select("credential_id, transports")
      .eq("user_id", context.userId);

    if (error) {
      return NextResponse.json(
        { error: "Unable to load registered Finance passkeys." },
        { status: 500 }
      );
    }

    const options = await generateRegistrationOptions({
      rpID,
      rpName,
      userID: Buffer.from(context.userId, "utf8"),
      userName: context.email,
      userDisplayName: context.profile.full_name || context.email,
      excludeCredentials: (existingPasskeys ?? []).map((passkey) => ({
        id: passkey.credential_id,
        transports: passkey.transports ?? [],
      })),
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
      },
      attestationType: "none",
      timeout: 120_000,
    });

    await saveFinancePasskeyChallenge(adminClient, {
      userId: context.userId,
      type: "REGISTRATION",
      challenge: options.challenge,
    });

    return NextResponse.json(options);
  }

  if (!isRegistrationResponse(parsed.data.response)) {
    return NextResponse.json(
      { error: "Passkey registration response is invalid." },
      { status: 400 }
    );
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const challenge = await consumeFinancePasskeyChallenge(adminClient, {
    userId: context.userId,
    type: "REGISTRATION",
  });

  if (!challenge) {
    return NextResponse.json(
      { error: "Passkey setup expired. Start enrollment again." },
      { status: 400 }
    );
  }

  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: parsed.data.response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Passkey registration could not be verified." },
      { status: 400 }
    );
  }

  const registration = verification.registrationInfo;
  if (!verification.verified || !registration?.userVerified) {
    return NextResponse.json(
      { error: "Passkey registration could not be verified." },
      { status: 400 }
    );
  }

  const { error: insertError } = await adminClient
    .from("finance_passkeys")
    .insert({
      user_id: context.userId,
      credential_id: registration.credential.id,
      public_key: Buffer.from(registration.credential.publicKey).toString(
        "base64url"
      ),
      sign_count: registration.credential.counter,
      transports: registration.credential.transports ?? [],
      device_type: registration.credentialDeviceType,
      backed_up: registration.credentialBackedUp,
      display_name: parsed.data.displayName ?? "Finance passkey",
    });

  if (insertError) {
    return NextResponse.json(
      { error: "Could not save this passkey. Try a different passkey." },
      { status: insertError.code === "23505" ? 409 : 500 }
    );
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .update({ require_mfa_reset: false })
    .eq("id", context.userId);

  if (profileError) {
    return NextResponse.json(
      { error: "Passkey saved, but Finance access setup did not complete." },
      { status: 500 }
    );
  }

  await recordAuditLog(adminClient, {
    actorId: context.userId,
    action: "FINANCE_PASSKEY_REGISTERED",
    targetAccountId: context.userId,
    targetResource: "finance_passkeys",
    newValue: {
      display_name: parsed.data.displayName ?? "Finance passkey",
      credential_device_type: registration.credentialDeviceType,
      backed_up: registration.credentialBackedUp,
    },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({
    ok: true,
    redirectTo: "/auth/passkey/verify?next=%2Ffinance",
  });
}
