"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, LoaderCircle, Phone, ShieldCheck } from "lucide-react";
import { Skeleton } from "@/components/ui";

interface CustomerContactData {
  profile: {
    email: string;
    full_name: string;
    created_at: string;
  };
  contact: {
    phone_number: string | null;
    phone_verified_at: string | null;
  } | null;
  pendingPhone: {
    phone_number: string;
    submitted_at: string;
  } | null;
  phoneVerification: {
    phone_number: string;
    status: string;
    expires_at: string | null;
    providerConfigured: boolean;
  } | null;
  changeHistory: Array<{
    id: string;
    old_phone_number: string | null;
    new_phone_number: string;
    changed_at: string;
  }>;
}

export function CustomerPhoneManagement() {
  const [data, setData] = useState<CustomerContactData | null>(null);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadProfile() {
    const response = await fetch("/api/portals/customer/profile", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not load customer contact details.");
    setData(payload);
    setPhoneNumber(payload.pendingPhone?.phone_number ?? "");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/portals/customer/profile", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load customer contact details.");
        if (active) {
          setData(payload);
          setPhoneNumber(payload.pendingPhone?.phone_number ?? "");
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(cause instanceof Error ? cause.message : "Could not load customer contact details.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(action: "request_phone_verification" | "verify_phone") {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/customer/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "verify_phone"
            ? { action, code }
            : { action, phoneNumber }
        ),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update your phone number.");
      if (payload.status === "VERIFIED") {
        setNotice("Phone number verified and saved.");
        setCode("");
        setPhoneNumber("");
      } else if (payload.providerConfigured === false) {
        setNotice(payload.message ?? "Phone saved as pending verification.");
      } else {
        setNotice("Verification code sent. Enter it below to confirm your number.");
      }
      await loadProfile();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your phone number.");
    } finally {
      setBusy(false);
    }
  }

  if (!data && !error) {
    return (
      <div
        className="space-y-3"
        role="status"
        aria-label="Loading secure contact settings"
      >
        <span className="sr-only">Loading secure contact settings…</span>
        <Skeleton className="h-5 w-44" />
        <Skeleton className="h-11 w-full rounded-lg" />
        <Skeleton className="h-10 w-32 rounded-lg" />
      </div>
    );
  }

  const request = data?.phoneVerification;
  const verificationPending = ["PENDING", "PROVIDER_UNCONFIGURED"].includes(request?.status ?? "");
  const currentPhoneIsVerified = Boolean(data?.contact?.phone_number && data.contact.phone_verified_at);
  const providerUnavailable =
    request?.status === "PROVIDER_UNCONFIGURED" || request?.providerConfigured === false;

  return (
    <section className="nexora-card space-y-5 rounded-2xl p-6">
      <header>
        <div className="flex items-center gap-2">
          <Phone className="h-4 w-4 text-cyan-300" />
          <h2 className="text-lg font-bold text-white">Mobile phone number</h2>
        </div>
        <p className="mt-1 text-sm text-white/55">
          Your phone is private to your account. Verify a new number before it can be used for paid orders.
        </p>
      </header>

      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}

      {currentPhoneIsVerified && (
        <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4">
          <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-emerald-200">
            <BadgeCheck className="h-4 w-4" /> Verified phone
          </p>
          <p className="mt-1 text-lg font-semibold text-white">{data?.contact?.phone_number}</p>
          <p className="mt-1 text-xs text-white/45">
            Verified {new Date(data?.contact?.phone_verified_at ?? "").toLocaleString()}
          </p>
        </div>
      )}

      {data?.pendingPhone && !currentPhoneIsVerified && !verificationPending && (
        <p className="rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-3 text-sm text-amber-100" role="status">
          {request?.status === "FAILED"
            ? "The last verification attempt did not complete. You can request a new code."
            : "Your phone number is pending verification. Verify it before placing a paid order."}
        </p>
      )}

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit("request_phone_verification");
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-white/65">
            {currentPhoneIsVerified ? "New phone number" : "Phone number"}
          </span>
          <input
            className="w-full rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/60"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+919876543210"
            value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)}
            required
          />
          <span className="block text-xs text-white/40">
            Include the country calling code in international format.
          </span>
        </label>
        <button
          disabled={busy || phoneNumber.trim().length < 8}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-2.5 text-sm font-semibold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
          {verificationPending ? "Resend verification code" : currentPhoneIsVerified ? "Verify new number" : "Save and verify"}
        </button>
      </form>

      {verificationPending && (
        <div className="rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-4">
          <p className="text-sm font-semibold text-amber-100">
            {providerUnavailable ? "Pending verification — SMS provider not configured" : "Verification code sent"}
          </p>
          {providerUnavailable ? (
            <p className="mt-2 text-xs leading-5 text-white/55">
              This number is not verified. Configure the server-side <code className="text-cyan-200">TWILIO_ACCOUNT_SID</code>, <code className="text-cyan-200">TWILIO_AUTH_TOKEN</code>, and <code className="text-cyan-200">TWILIO_VERIFY_SERVICE_SID</code> values to enable SMS verification.
            </p>
          ) : (
            <form
              className="mt-3 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                void submit("verify_phone");
              }}
            >
              <label className="block space-y-1.5">
                <span className="text-xs text-white/60">Verification code</span>
                <input
                  className="w-full rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm tracking-[0.2em] text-white outline-none focus:border-cyan-300/60"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 10))}
                  minLength={4}
                  maxLength={10}
                  required
                />
              </label>
              <button
                disabled={busy || code.length < 4}
                className="inline-flex items-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50"
              >
                {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                Verify phone
              </button>
              {request?.expires_at && (
                <p className="text-xs text-white/40">
                  Code expires {new Date(request.expires_at).toLocaleTimeString()}.
                </p>
              )}
            </form>
          )}
        </div>
      )}

      {data?.changeHistory.length ? (
        <div className="border-t border-white/10 pt-4">
          <h3 className="text-sm font-semibold text-white">Recent contact changes</h3>
          <ol className="mt-2 space-y-2">
            {data.changeHistory.map((change) => (
              <li key={change.id} className="text-xs text-white/55">
                <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-cyan-200" />
                Number verified on {new Date(change.changed_at).toLocaleDateString()}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
