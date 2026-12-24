import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Code2, Layers3, Monitor } from "lucide-react";
import { unstable_cache } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getOptionalEnv } from "@/lib/env";
import { PublicSiteShell } from "@/components/public/PublicSiteShell";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Services | Black Market Digital Studio",
  description: "Explore Black Market services and pricing from the live studio catalogue.",
};

interface Service {
  id: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  price_cents: number;
  delivery_days: number | null;
}

const getServices = unstable_cache(
  async (): Promise<Service[]> => {
    const { data, error } = await createSupabaseAdminClient()
      .from("products")
      .select("id, slug, name, short_description, description, price_cents, delivery_days")
      .eq("is_published", true)
      .order("name")
      .returns<Service[]>();
    if (error) throw new Error(error.message);
    return data ?? [];
  },
  ["public-service-catalog"],
  { revalidate: 300 }
);

function formatPrice(priceCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(priceCents / 100);
}

export default async function ServicesPage() {
  let services: Service[] = [];
  let unavailable = false;
  const env = getOptionalEnv();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    unavailable = true;
  } else {
    try {
      services = await getServices();
    } catch (error) {
      console.error("Could not load the public service catalogue.", error);
      unavailable = true;
    }
  }

  return (
    <PublicSiteShell services={services.map(({ name, slug }) => ({ name, slug }))}>
      <main className="min-h-screen bg-[var(--public-bg)] text-[var(--public-text)]">
      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--public-muted)]">Marketplace</p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Services built around real project requirements.
        </h1>
        <p className="mt-5 max-w-2xl leading-7 text-[var(--public-muted)]">
          Browse the live studio catalogue. Prices and delivery information come directly from the published database record.
        </p>

        {unavailable ? (
          <p role="status" className="mt-10 rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-5 text-sm text-amber-100">
            The live catalogue is temporarily unavailable.
          </p>
        ) : services.length ? (
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {services.map((service, index) => {
              const Icon = index % 3 === 0 ? Monitor : index % 3 === 1 ? Code2 : Layers3;
              return (
                <article key={service.id} className="rounded-2xl border border-[var(--public-line)] bg-[var(--public-surface)] p-6 transition duration-200 hover:-translate-y-1 hover:border-[var(--public-accent)]">
                  <span className="grid h-11 w-11 place-items-center rounded-xl border border-[var(--public-line)] bg-[var(--public-raised)] text-[var(--public-muted)]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 className="mt-6 text-xl font-semibold">{service.name}</h2>
                  <p className="mt-3 min-h-12 text-sm leading-6 text-[var(--public-muted)]">
                    {service.short_description || service.description}
                  </p>
                  <div className="mt-6 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.15em] text-[var(--public-muted)]">Starting at</p>
                      <p className="mt-1 font-semibold">{formatPrice(service.price_cents)}</p>
                      {service.delivery_days && (
                        <p className="mt-1 text-xs text-[var(--public-muted)]">Delivery: {service.delivery_days} days</p>
                      )}
                    </div>
                    <Link href={`/services/${service.slug}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--public-line)] px-3 text-xs font-semibold hover:border-[var(--public-accent)]">
                      View details <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p role="status" className="mt-10 rounded-2xl border border-[var(--public-line)] p-5 text-sm text-[var(--public-muted)]">
            No published services are available yet.
          </p>
        )}
      </section>
      </main>
    </PublicSiteShell>
  );
}
