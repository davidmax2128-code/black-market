"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { BadgeCheck, Camera, CircleUserRound, LoaderCircle, ShieldCheck } from "lucide-react";

interface WorkerProfileData {
  profile: {
    email: string;
    full_name: string;
    avatar_url: string | null;
    account_status: string;
    created_at: string;
  };
  employee: {
    employee_code: string;
    department: string;
    job_title: string;
    employment_status: string;
    hired_at: string;
  } | null;
  contact: {
    phone_number: string | null;
    phone_verified_at: string | null;
    phone_submitted_at: string | null;
  } | null;
  phoneVerification: {
    id: string;
    phone_number: string;
    status: string;
    expires_at: string | null;
    created_at: string;
    providerConfigured: boolean;
  } | null;
  changeHistory: Array<{
    id: string;
    field_name: string;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
  }>;
  emailVerified: boolean;
}

function isHttpUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    return ["https:", "http:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

export function WorkerProfileClient() {
  const router = useRouter();
  const [data, setData] = useState<WorkerProfileData | null>(null);
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadProfile() {
    const response = await fetch("/api/portals/worker/profile");
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error ?? "Could not load worker profile.");
    }
    setData(payload);
    setFullName(payload.profile.full_name ?? "");
    setPhoneNumber(payload.phoneVerification?.phone_number ?? payload.contact?.phone_number ?? "");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/portals/worker/profile")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error ?? "Could not load worker profile.");
        if (active) {
          setData(payload);
          setFullName(payload.profile.full_name ?? "");
          setPhoneNumber(payload.phoneVerification?.phone_number ?? payload.contact?.phone_number ?? "");
        }
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Could not load worker profile.");
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(action: string, values: Record<string, string>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/portals/worker/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...values }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Could not update your profile.");
      if (payload.status === "VERIFIED") {
        setNotice("Phone number verified successfully.");
        setCode("");
      } else if (payload.providerConfigured === false) {
        setNotice(payload.message ?? "Your phone number was saved and is awaiting verification.");
      } else if (action === "request_phone_verification") {
        setNotice("Verification code sent. Enter it below to confirm your number.");
      } else {
        setNotice("Profile updated.");
      }
      await loadProfile();
      if (action === "update_name") router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your profile.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return <p className="text-sm text-rose-300" role="alert">{error}</p>;
  }
  if (!data) {
    return <p className="text-sm text-white/55">Loading your secure profile…</p>;
  }

  const verification = data.phoneVerification;
  const verifiedPhone = Boolean(data.contact?.phone_number && data.contact.phone_verified_at);
  const verificationPending = ["PENDING", "PROVIDER_UNCONFIGURED"].includes(verification?.status ?? "");
  const profilePhone = data.contact?.phone_number ?? verification?.phone_number ?? null;
  const avatarUrl = isHttpUrl(data.profile.avatar_url) ? data.profile.avatar_url : null;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="nexora-card flex flex-col gap-5 rounded-2xl p-6 sm:flex-row sm:items-center">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-cyan-300/30 bg-cyan-300/10">
          {avatarUrl ? (
            <Image
              className="h-full w-full object-cover"
              src={avatarUrl}
              alt={`${data.profile.full_name || "Worker"} profile`}
              referrerPolicy="no-referrer"
              width={80}
              height={80}
              unoptimized
            />
          ) : data.profile.full_name ? (
            <span className="text-2xl font-bold text-cyan-200">
              {data.profile.full_name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}
            </span>
          ) : (
            <CircleUserRound className="h-9 w-9 text-cyan-200" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">WORKER PROFILE</p>
          <h1 className="mt-1 text-2xl font-bold text-white">{data.profile.full_name || "Worker profile"}</h1>
          <p className="mt-1 text-sm text-white/55">{data.employee?.job_title || "Team member"} · {data.employee?.department || "Department not set"}</p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/75">
          <ShieldCheck className="h-4 w-4 text-emerald-300" />
          {data.profile.account_status.replace(/_/g, " ")}
        </div>
      </header>

      {error && <p className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200" role="alert">{error}</p>}
      {notice && <p className="rounded-xl border border-emerald-300/25 bg-emerald-300/10 p-3 text-sm text-emerald-100" role="status">{notice}</p>}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="nexora-card space-y-5 rounded-2xl p-6">
          <div>
            <h2 className="text-lg font-bold text-white">Personal details</h2>
            <p className="mt-1 text-sm text-white/55">Your identity and employment information is linked to your existing staff account.</p>
          </div>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit("update_name", { fullName });
            }}
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-white/60">Full name</span>
              <input className="w-full rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/60" value={fullName} onChange={(event) => setFullName(event.target.value)} minLength={2} maxLength={100} required />
            </label>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-white/45">Email and employee identifiers are managed by your organization.</p>
              <button disabled={busy || fullName.trim().length < 2} className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
                {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
                Save name
              </button>
            </div>
          </form>

          <dl className="grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
            <div><dt className="text-xs text-white/45">Work email</dt><dd className="mt-1 break-all text-sm text-white">{data.profile.email}</dd></div>
            <div>
              <dt className="text-xs text-white/45">Phone number</dt>
              <dd className="mt-1 text-sm text-white">{profilePhone ?? "Not provided"}</dd>
              {profilePhone && <dd className="mt-1 text-xs text-white/45">{verifiedPhone ? "Verified" : "Not verified"}</dd>}
            </div>
            <div><dt className="text-xs text-white/45">Email verification</dt><dd className="mt-1 flex items-center gap-1.5 text-sm text-white">{data.emailVerified ? <><BadgeCheck className="h-4 w-4 text-emerald-300" /> Verified</> : "Pending"}</dd></div>
            <div><dt className="text-xs text-white/45">Employee code</dt><dd className="mt-1 text-sm text-white">{data.employee?.employee_code ?? "—"}</dd></div>
            <div><dt className="text-xs text-white/45">Department</dt><dd className="mt-1 text-sm text-white">{data.employee?.department ?? "—"}</dd></div>
            <div><dt className="text-xs text-white/45">Job title</dt><dd className="mt-1 text-sm text-white">{data.employee?.job_title ?? "—"}</dd></div>
            <div><dt className="text-xs text-white/45">Employment status</dt><dd className="mt-1 text-sm text-white">{data.employee?.employment_status ?? "—"}</dd></div>
            <div><dt className="text-xs text-white/45">Joined</dt><dd className="mt-1 text-sm text-white">{new Date(data.employee?.hired_at ?? data.profile.created_at).toLocaleDateString()}</dd></div>
          </dl>
        </section>

        <section className="nexora-card space-y-5 rounded-2xl p-6">
          <div>
            <div className="flex items-center gap-2">
              <Camera className="h-4 w-4 text-cyan-300" />
              <h2 className="text-lg font-bold text-white">Contact number</h2>
            </div>
            <p className="mt-1 text-sm text-white/55">A valid number is required for your worker account. Your current verified number remains active until a replacement is verified.</p>
          </div>

          {verifiedPhone && (
            <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/[0.06] p-4">
              <p className="text-xs uppercase tracking-wide text-emerald-200">Verified number</p>
              <p className="mt-1 text-lg font-semibold text-white">{data.contact?.phone_number}</p>
              <p className="mt-1 text-xs text-white/45">Verified {new Date(data.contact?.phone_verified_at ?? "").toLocaleString()}</p>
            </div>
          )}

          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit("request_phone_verification", { phoneNumber });
            }}
          >
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-white/60">{verifiedPhone ? "New phone number" : "Phone number"}</span>
              <input className="w-full rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-300/60" type="tel" inputMode="tel" autoComplete="tel" placeholder="+919876543210" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} required />
              <span className="block text-xs text-white/40">Include the country calling code in international format (E.164).</span>
            </label>
            <button disabled={busy || phoneNumber.trim().length < 8} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cyan-300/30 bg-cyan-300/10 px-4 py-2.5 text-sm font-semibold text-cyan-100 disabled:cursor-not-allowed disabled:opacity-50">
              {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {verifiedPhone ? "Verify new number" : "Save and verify"}
            </button>
          </form>

          {verificationPending && (
            <div className="rounded-xl border border-amber-300/25 bg-amber-300/[0.06] p-4">
              <p className="text-sm font-semibold text-amber-100">
                {verification?.status === "PROVIDER_UNCONFIGURED" || !verification?.providerConfigured
                  ? "Verification pending — no SMS provider configured"
                  : "Verification code sent"}
              </p>
              <p className="mt-1 break-all text-xs text-white/55">Submitted number: {verification?.phone_number}</p>
              {verification?.status === "PROVIDER_UNCONFIGURED" || !verification?.providerConfigured ? (
                <p className="mt-2 text-xs leading-5 text-white/55">
                  Your number has not been marked verified. A portal administrator must configure Twilio Verify using <code className="text-cyan-200">TWILIO_ACCOUNT_SID</code>, <code className="text-cyan-200">TWILIO_AUTH_TOKEN</code>, and <code className="text-cyan-200">TWILIO_VERIFY_SERVICE_SID</code>.
                </p>
              ) : (
                <form
                  className="mt-3 space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void submit("verify_phone", { code });
                  }}
                >
                  <label className="block space-y-1.5">
                    <span className="text-xs text-white/60">Verification code</span>
                    <input className="w-full rounded-xl border border-white/10 bg-[#070B14] px-3 py-2.5 text-sm tracking-[0.2em] text-white outline-none focus:border-cyan-300/60" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 10))} minLength={4} maxLength={10} required />
                  </label>
                  <button disabled={busy || code.length < 4} className="w-full rounded-xl bg-emerald-300 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">Confirm code</button>
                </form>
              )}
            </div>
          )}

          <div className="border-t border-white/10 pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-white/45">Contact changes</p>
            <ul className="mt-3 space-y-2">
              {data.changeHistory.filter((item) => item.field_name === "phone_number").slice(0, 4).map((item) => (
                <li key={item.id} className="text-xs text-white/55">
                  {item.old_value ? `${item.old_value} → ` : ""}{item.new_value} · {new Date(item.created_at).toLocaleDateString()}
                </li>
              ))}
              {!data.changeHistory.some((item) => item.field_name === "phone_number") && (
                <li className="text-xs text-white/40">No verified phone changes recorded.</li>
              )}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
