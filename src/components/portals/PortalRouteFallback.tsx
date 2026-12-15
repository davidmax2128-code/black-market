"use client";

import { Skeleton } from "@/components/ui";

type PortalRouteFallbackProps = {
  portal: string;
};

export function PortalRouteLoading({ portal }: PortalRouteFallbackProps) {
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
