"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Skeleton } from "@/components/ui";

type PortalRouteFallbackProps = {
  portal: string;
};

export function PortalRouteLoading({ portal }: PortalRouteFallbackProps) {
  const router = useRouter();
  const [loadingTooLong, setLoadingTooLong] = useState(false);

  useEffect(() => {
    if (portal !== "WORKER") return;
    const timeout = window.setTimeout(() => setLoadingTooLong(true), 8000);
    return () => window.clearTimeout(timeout);
  }, [portal]);

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-[#070B14] px-6 text-white"
      aria-busy="true"
      aria-label={`Loading ${portal} portal`}
    >
      <div className="w-full max-w-xl space-y-4" aria-hidden="true">
        <Skeleton className="h-3 w-24 bg-cyan-300/30" />
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-32 rounded-2xl border border-white/10 bg-white/[0.03]" />
      </div>
      {portal === "WORKER" && loadingTooLong && (
        <div
          className="absolute inset-x-6 bottom-8 mx-auto max-w-xl text-center"
          role="status"
          aria-live="polite"
        >
          <p className="text-sm text-white/65">
            Your secure workspace is taking longer than usual to load.
          </p>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="mt-3 min-h-11 rounded-xl border border-cyan-300/25 bg-cyan-300/10 px-4 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-300/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
          >
            Retry loading
          </button>
        </div>
      )}
    </main>
  );
}

export function PortalRouteNotFound({ portal }: PortalRouteFallbackProps) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#070B14] px-6 text-white">
      <section className="nexora-card w-full max-w-lg rounded-2xl p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
          {portal}
        </p>
        <h1 className="mt-3 text-2xl font-bold">Page not found</h1>
        <p className="mt-2 text-sm text-white/65">
          The page may have moved, or you may not have access to it.
        </p>
        <a
          href="/customer/login"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1677FF] px-5 font-semibold text-white outline-none transition hover:bg-[#0f65dd] focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B14]"
        >
          Return to portal login
        </a>
      </section>
    </main>
  );
}

export function PortalRouteError({
  portal,
  reset,
}: PortalRouteFallbackProps & { reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#070B14] px-6 text-white">
      <section className="nexora-card w-full max-w-lg rounded-2xl p-8 text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
          {portal}
        </p>
        <h1 className="mt-3 text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-sm text-white/65">
          Your account and saved work are unchanged. Please try again.
        </p>
        <button
          type="button"
          onClick={reset}
          className="mt-6 min-h-11 rounded-xl bg-[#1677FF] px-5 font-semibold text-white outline-none transition hover:bg-[#0f65dd] focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B14]"
        >
          Try again
        </button>
      </section>
    </main>
  );
}
