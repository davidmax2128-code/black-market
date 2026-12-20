import { NextResponse } from "next/server";
import {
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type WebAuthnCredential,
} from "@simplewebauthn/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import {
  consumeFinancePasskeyChallenge,
  getPasskeyRelyingParty,
  isAuthenticationResponse,
  saveFinancePasskeyChallenge,
} from "@/lib/auth/passkeys";
import {
  checkRateLimit,
  getClientMetadata,
  isAllowedOrigin,
  sanitizeRedirectPath,
} from "@/lib/auth/security-utils";
import { getAuthContext, upgradeActiveSessionWithPasskey } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const requestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("options") }),
  z.object({
    action: z.literal("verify"),
    response: z.unknown(),
    next: z.string().optional(),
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

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Finance passkey request." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { rpID, origin } = getPasskeyRelyingParty();
  const { ipAddress, userAgent } = getClientMetadata(request.headers);

  if (parsed.data.action === "options") {
    const rateLimit = await checkRateLimit(
      `finance-passkey-options:${context.userId}:${ipAddress}`,
      10,
      5 * 60 * 1000
    );
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many passkey attempts. Wait before trying again." },
        { status: 429 }
      );
    }

    const { data: passkeys, error } = await adminClient
      .from("finance_passkeys")
      .select("credential_id, transports")
      .eq("user_id", context.userId);

    if (error) {
      return NextResponse.json(
        { error: "Unable to load registered Finance passkeys." },
        { status: 500 }
      );
    }
    if (!passkeys?.length) {
      return NextResponse.json(
        { error: "Enroll a Finance passkey before verifying." },
        { status: 409 }
      );
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: passkeys.map((passkey) => ({
        id: passkey.credential_id,
        transports: passkey.transports ?? [],
      })),
      userVerification: "required",
      timeout: 60_000,
    });

    await saveFinancePasskeyChallenge(adminClient, {
      userId: context.userId,
      type: "AUTHENTICATION",
      challenge: options.challenge,
    });

    return NextResponse.json(options);
  }

  if (!isAuthenticationResponse(parsed.data.response)) {
    return NextResponse.json(
      { error: "Passkey response is invalid." },
      { status: 400 }
    );
  }

  const rateLimit = await checkRateLimit(
    `finance-passkey-verify:${context.userId}:${ipAddress}`,
    6,
    5 * 60 * 1000
  );
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many passkey attempts. Wait before trying again." },
      { status: 429 }
    );
  }

  const challenge = await consumeFinancePasskeyChallenge(adminClient, {
    userId: context.userId,
    type: "AUTHENTICATION",
  });
  if (!challenge) {
    return NextResponse.json(
      { error: "Passkey challenge expired. Start verification again." },
      { status: 400 }
    );
  }

  const credentialId = parsed.data.response.id;
  const { data: passkey, error: passkeyError } = await adminClient
    .from("finance_passkeys")
    .select("id, credential_id, public_key, sign_count, transports")
    .eq("user_id", context.userId)
    .eq("credential_id", credentialId)
    .maybeSingle();

  if (passkeyError || !passkey) {
    return NextResponse.json(
      { error: "This passkey is not registered to your Finance account." },
      { status: 401 }
    );
  }

  let verification;
  try {
    const credential: WebAuthnCredential = {
      id: passkey.credential_id,
      publicKey: Buffer.from(passkey.public_key, "base64url"),
      counter: Number(passkey.sign_count),
      transports: passkey.transports ?? [],
    };
    verification = await verifyAuthenticationResponse({
      response: parsed.data.response,
      expectedChallenge: challenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential,
      requireUserVerification: true,
    });
  } catch {
    return NextResponse.json(
      { error: "Passkey verification failed. Try again." },
      { status: 401 }
    );
  }

  if (!verification.verified || !verification.authenticationInfo.userVerified) {
    return NextResponse.json(
      { error: "Passkey verification failed. Try again." },
      { status: 401 }
    );
  }

  const { error: counterError } = await adminClient
    .from("finance_passkeys")
    .update({
      sign_count: verification.authenticationInfo.newCounter,
      last_used_at: new Date().toISOString(),
    })
    .eq("id", passkey.id);

  if (counterError) {
    return NextResponse.json(
      { error: "Passkey was verified, but its security record could not be updated." },
      { status: 500 }
    );
  }

  const { data: factors, error: factorsError } =
    await adminClient.auth.admin.mfa.listFactors({
      userId: context.userId,
    });
  if (factorsError) {
    return NextResponse.json(
      { error: "Passkey was verified, but legacy authenticator cleanup failed." },
      { status: 500 }
    );
  }

  for (const factor of factors?.factors ?? []) {
    if (factor.factor_type === "totp") {
      const { error } = await adminClient.auth.admin.mfa.deleteFactor({
        id: factor.id,
        userId: context.userId,
      });
      if (error) {
        return NextResponse.json(
          { error: "Passkey was verified, but legacy authenticator cleanup failed." },
          { status: 500 }
        );
      }
    }
  }

  const { error: profileError } = await adminClient
    .from("profiles")
    .update({
      mfa_enabled: false,
      mfa_enrolled_at: null,
      mfa_verified_at: null,
      require_mfa_reset: false,
    })
    .eq("id", context.userId);
  if (profileError) {
    return NextResponse.json(
      { error: "Passkey was verified, but account security status could not be updated." },
      { status: 500 }
    );
  }

  const { error: recoveryCodeError } = await adminClient
    .from("mfa_recovery_codes")
    .delete()
    .eq("user_id", context.userId);
  if (recoveryCodeError) {
    return NextResponse.json(
      { error: "Passkey was verified, but legacy recovery codes could not be cleared." },
      { status: 500 }
    );
  }

  await upgradeActiveSessionWithPasskey(adminClient, context.userId);

  await recordAuditLog(adminClient, {
    actorId: context.userId,
    action: "FINANCE_PASSKEY_VERIFIED",
    targetAccountId: context.userId,
    targetResource: `finance_passkeys:${passkey.id}`,
    newValue: { user_verified: true },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({
    ok: true,
    redirectTo: sanitizeRedirectPath(parsed.data.next, "/finance"),
  });
}
