"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, LoaderCircle, Phone } from "lucide-react";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadProfile() {
    const response = await fetch("/api/portals/customer/profile", { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error ?? "Could not load customer contact details.");
    setData(payload);
    setPhoneNumber(payload.contact?.phone_number ?? payload.pendingPhone?.phone_number ?? "");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/portals/customer/profile", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load customer contact details.");
        if (active) {
          setData(payload);
          setPhoneNumber(payload.contact?.phone_number ?? payload.pendingPhone?.phone_number ?? "");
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

  async function submit() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/customer/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save_phone", phoneNumber }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update your phone number.");
      setNotice("Phone number saved.");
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

  const currentPhoneIsVerified = Boolean(data?.contact?.phone_number && data.contact.phone_verified_at);
  const hasSavedPhone = Boolean(data?.contact?.phone_number);

  return (
    <section className="nexora-card space-y-5 rounded-2xl p-6">
      <header>
        <div className="flex items-center gap-2">
          <Phone className="h-4 w-4 text-cyan-300" />
          <h2 className="text-lg font-bold text-white">Mobile phone number</h2>
        </div>
        <p className="mt-1 text-sm text-white/55">
          Save a contact number for your account. SMS/OTP verification is not
          enabled unless your deployed environment has a configured provider.
        </p>
      </header>

      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}

      {hasSavedPhone && (
        <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4">
          <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-emerald-200">
            {currentPhoneIsVerified
              ? <><BadgeCheck className="h-4 w-4" /> Verified phone</>
              : <><Phone className="h-4 w-4" /> Saved phone</>}
          </p>
          <p className="mt-1 text-lg font-semibold text-white">{data?.contact?.phone_number}</p>
          {currentPhoneIsVerified && (
            <p className="mt-1 text-xs text-white/45">
              Verified {new Date(data?.contact?.phone_verified_at ?? "").toLocaleString()}
            </p>
          )}
          {!currentPhoneIsVerified && (
            <p className="mt-2 text-xs text-amber-100/75">
              Status: not verified. This number is saved for authorized account and order use.
            </p>
          )}
        </div>
      )}

      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-white/65">
            Phone number
          </span>
          <input
            className="w-full rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/60"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="9876543210"
            value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)}
            required
          />
        </label>
        <button
          disabled={busy || phoneNumber.trim().length < 8}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-2.5 text-sm font-semibold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
          Save phone number
        </button>
      </form>

      {data?.changeHistory.length ? (
        <div className="border-t border-white/10 pt-4">
          <h3 className="text-sm font-semibold text-white">Recent contact changes</h3>
          <ol className="mt-2 space-y-2">
            {data.changeHistory.map((change) => (
              <li key={change.id} className="text-xs text-white/55">
                Number updated on {new Date(change.changed_at).toLocaleDateString()}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}
