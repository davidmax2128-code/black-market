"use client";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#070B14] text-white">
        <main className="flex min-h-screen items-center justify-center px-6">
          <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-white/[0.04] p-8 text-center shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">
              BLACK MARKET DIGITAL STUDIO
            </p>
            <h1 className="mt-3 text-2xl font-bold">We couldn’t load this page</h1>
            <p className="mt-2 text-sm text-white/65">
              Please retry. Your account data has not been changed.
            </p>
            <button
              type="button"
              onClick={reset}
              className="mt-6 min-h-11 rounded-xl bg-[#1677FF] px-5 font-semibold text-white outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#070B14]"
            >
              Try again
            </button>
          </section>
        </main>
      </body>
    </html>
  );
}
