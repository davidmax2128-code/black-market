"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { AlertTriangle, KeyRound, Loader2, ShieldCheck } from "lucide-react";

type PasskeyMode = "enroll" | "verify";

interface FinancePasskeyFlowProps {
  mode: PasskeyMode;
}

export function getPasskeyErrorMessage(error: unknown): string {
  if (error instanceof Error && error.name === "NotAllowedError") {
    return "Your browser could not complete the passkey prompt. It may have timed out or been cancelled. Complete the Windows Hello or device prompt, or connect a security key, then try again.";
  }
  if (error instanceof Error) return error.message;
  return "The passkey request could not be completed. Try again or use a compatible security key.";
}

export function getPasskeyReauthenticationPath(status: number): string | null {
  return status === 401 ? "/finance/login?reason=auth_required" : null;
}

export function FinancePasskeyLoading() {
  return (
    <main className="nexora-grid-bg flex min-h-screen items-center justify-center px-4 py-10">
      <section
        role="status"
        aria-live="polite"
        className="nexora-card flex w-full max-w-lg items-center justify-center gap-3 rounded-2xl p-7 text-sm text-[#F8FAFC]/75"
      >
        <Loader2 className="h-4 w-4 animate-spin text-[#22D3EE]" />
        Loading your secure Finance passkey screen...
      </section>
    </main>
  );
}

export function FinancePasskeyFlow({ mode }: FinancePasskeyFlowProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") ?? "/finance";
  const endpoint =
    mode === "enroll"
      ? "/api/auth/passkey/register"
      : "/api/auth/passkey/verify";
  const [options, setOptions] = useState<
    | PublicKeyCredentialCreationOptionsJSON
    | PublicKeyCredentialRequestOptionsJSON
    | null
  >(null);
  const [displayName, setDisplayName] = useState("Finance passkey");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadOptions() {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "options" }),
        });
        const data = await response.json();
        if (!active) return;

        const reauthenticationPath =
          mode === "verify" ? getPasskeyReauthenticationPath(response.status) : null;
        if (reauthenticationPath) {
          router.replace(reauthenticationPath);
          return;
        }
        if (response.status === 409 && mode === "verify") {
          router.replace("/auth/passkey/enroll?portal=FINANCE");
          return;
        }
        if (!response.ok) {
          setError(data.error ?? "Unable to prepare passkey security.");
          setLoading(false);
          return;
        }

        setOptions(data);
        setLoading(false);
      } catch {
        if (active) {
          setError("Unable to reach the Finance passkey service.");
          setLoading(false);
        }
      }
    }

    loadOptions();
    return () => {
      active = false;
    };
  }, [endpoint, mode, router]);

  async function handlePasskey() {
    if (!options) return;
    if (!browserSupportsWebAuthn()) {
      setError("This browser does not support passkeys. Try a current browser or device.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const passkeyResponse =
        mode === "enroll"
          ? await startRegistration({
              optionsJSON: options as PublicKeyCredentialCreationOptionsJSON,
            })
          : await startAuthentication({
              optionsJSON: options as PublicKeyCredentialRequestOptionsJSON,
            });
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "enroll"
            ? {
                action: "verify",
                response: passkeyResponse,
                displayName,
              }
            : {
                action: "verify",
                response: passkeyResponse,
                next: nextPath,
              }
        ),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error ?? "Passkey verification failed.");
        setSubmitting(false);
        return;
      }

      router.replace(data.redirectTo ?? "/finance");
      router.refresh();
    } catch (cause) {
      setError(getPasskeyErrorMessage(cause));
      setSubmitting(false);
    }
  }

  const isEnrollment = mode === "enroll";

  return (
    <main className="nexora-grid-bg flex min-h-screen items-center justify-center px-4 py-10">
      <section className="nexora-card w-full max-w-lg rounded-2xl border border-[#22D3EE]/30 p-7 sm:p-9">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#22D3EE]/10 text-[#22D3EE]">
          {isEnrollment ? (
            <KeyRound className="h-6 w-6" />
          ) : (
            <ShieldCheck className="h-6 w-6" />
          )}
        </div>
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
          Finance security
        </p>
        <h1 className="mt-2 text-2xl font-bold text-[#F8FAFC]">
          {isEnrollment ? "Set up a Finance passkey" : "Verify your passkey"}
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#F8FAFC]/70">
          {isEnrollment
            ? "Use a passkey on this device or a compatible security key. After enrollment, passkeys replace authenticator codes for Finance sign-in."
            : "Confirm your identity with a registered Finance passkey to continue."}
        </p>
        <p className="mt-3 text-xs leading-5 text-[#F8FAFC]/55">
          Your device may ask for its own screen-lock PIN or biometrics. Black Market
          does not set or receive that PIN.
        </p>

        {isEnrollment && (
          <label className="mt-6 block text-xs font-semibold uppercase tracking-wider text-[#F8FAFC]/75">
            Passkey label
            <input
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              maxLength={60}
              className="nexora-input mt-2 w-full rounded-xl px-4 py-3 text-sm normal-case"
            />
          </label>
        )}

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handlePasskey}
          disabled={loading || submitting || !options}
          className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-4 py-3 text-sm font-semibold text-[#F8FAFC] hover:bg-[#1677FF]/90 disabled:opacity-60"
        >
          {(loading || submitting) && (
            <Loader2 className="h-4 w-4 animate-spin" />
          )}
          <span>
            {loading
              ? "Preparing secure passkey..."
              : submitting
                ? "Waiting for your device..."
                : isEnrollment
                  ? "Create passkey"
                  : "Continue with passkey"}
          </span>
        </button>

        <a
          href="/finance/login"
          className="mt-5 block text-center text-xs font-semibold text-[#22D3EE] hover:underline"
        >
          Return to Finance sign-in
        </a>
      </section>
    </main>
  );
}
