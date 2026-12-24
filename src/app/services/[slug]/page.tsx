import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getOptionalEnv } from "@/lib/env";
import { PublicSiteShell } from "@/components/public/PublicSiteShell";
import { PublicSupportButton } from "@/components/public/PublicSupportButton";

interface PackageRow {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  delivery_days: number | null;
  features: unknown;
  sort_order: number;
}

interface ServiceRow {
  id: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  price_cents: number;
  delivery_days: number | null;
  features: unknown;
  deliverables: unknown;
  requirements: string;
  customer_instructions: string;
  previous_work_samples: unknown;
}

export const dynamic = "force-dynamic";

function asTextList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

function formatPrice(priceCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(priceCents / 100);
}

async function getService(slug: string) {
  const env = getOptionalEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const adminClient = createSupabaseAdminClient();
  const { data, error } = await adminClient
    .from("products")
    .select("id, slug, name, short_description, description, price_cents, delivery_days, features, deliverables, requirements, customer_instructions, previous_work_samples")
    .eq("slug", slug)
    .eq("is_published", true)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;

  const { data: packages, error: packagesError } = await adminClient
    .from("product_packages")
    .select("id, name, description, price_cents, delivery_days, features, sort_order")
    .eq("product_id", data.id)
    .eq("is_published", true)
    .order("sort_order")
    .returns<PackageRow[]>();
  if (packagesError) throw new Error(packagesError.message);

  return { service: data as ServiceRow, packages: packages ?? [] };
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const result = await getService(slug).catch(() => null);
  if (!result) return { title: "Service not found | Black Market" };
  return {
    title: `${result.service.name} | Black Market Digital Studio`,
    description: result.service.short_description || result.service.description,
  };
}

export default async function ServiceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getService(slug).catch((error) => {
    console.error("Could not load service details.", error);
    return null;
  });
  if (!result) notFound();

  const { service, packages } = result;
  const features = asTextList(service.features);
  const deliverables = asTextList(service.deliverables);
  const samples = asTextList(service.previous_work_samples);

  return (
    <PublicSiteShell services={[{ name: service.name, slug: service.slug }]}>
      <main className="min-h-screen bg-[var(--public-bg)] text-[var(--public-text)]">
      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-[1.25fr_0.75fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--public-muted)]">Black Market service</p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">{service.name}</h1>
            <p className="mt-5 max-w-2xl text-lg leading-8 text-[var(--public-muted)]">
              {service.short_description || service.description}
            </p>

            {features.length > 0 && (
              <div className="mt-10">
                <h2 className="text-xl font-semibold">What is included</h2>
                <ul className="mt-5 grid gap-3 sm:grid-cols-2">
                  {features.map((feature) => (
                    <li key={feature} className="flex gap-3 rounded-xl border border-[var(--public-line)] bg-[var(--public-surface)] p-4 text-sm text-[var(--public-muted)]">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--public-accent)]" aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {deliverables.length > 0 && (
              <div className="mt-10">
                <h2 className="text-xl font-semibold">Deliverables</h2>
                <ul className="mt-4 grid gap-2 text-sm text-[var(--public-muted)]">
                  {deliverables.map((deliverable) => <li key={deliverable}>• {deliverable}</li>)}
                </ul>
              </div>
            )}

            {service.requirements && (
              <div className="mt-10">
                <h2 className="text-xl font-semibold">Requirements</h2>
                <p className="mt-3 whitespace-pre-wrap leading-7 text-[var(--public-muted)]">{service.requirements}</p>
              </div>
            )}

            {service.customer_instructions && (
              <div className="mt-10">
                <h2 className="text-xl font-semibold">Before you order</h2>
                <p className="mt-3 whitespace-pre-wrap leading-7 text-[var(--public-muted)]">{service.customer_instructions}</p>
              </div>
            )}

            {samples.length > 0 && (
              <div className="mt-10">
                <h2 className="text-xl font-semibold">Previous work samples</h2>
                <ul className="mt-4 grid gap-2 text-sm text-[var(--public-muted)]">
                  {samples.map((sample) => <li key={sample}>{sample}</li>)}
                </ul>
              </div>
            )}
          </div>

          <aside className="h-fit rounded-2xl border border-[var(--public-line)] bg-[var(--public-surface)] p-6 lg:sticky lg:top-6">
            <p className="text-xs uppercase tracking-[0.15em] text-[var(--public-muted)]">Starting price</p>
            <p className="mt-2 text-3xl font-semibold">{formatPrice(service.price_cents)}</p>
            {service.delivery_days && (
              <p className="mt-2 text-sm text-[var(--public-muted)]">Configured delivery: {service.delivery_days} days</p>
            )}

            {packages.length > 0 ? (
              <div className="mt-6 grid gap-3">
                {packages.map((item) => (
                  <article key={item.id} className="rounded-xl border border-[var(--public-line)] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">{item.name}</h3>
                      <strong>{formatPrice(item.price_cents)}</strong>
                    </div>
                    {item.description && <p className="mt-2 text-sm leading-6 text-[var(--public-muted)]">{item.description}</p>}
                    {item.delivery_days && <p className="mt-2 text-xs text-[var(--public-muted)]">{item.delivery_days} days</p>}
                  </article>
                ))}
              </div>
            ) : (
              <p className="mt-6 text-sm text-[var(--public-muted)]">No additional packages are configured.</p>
            )}

            <Link href={`/customer/register?service=${encodeURIComponent(service.slug)}`} className="mt-6 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[var(--public-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--public-accent)]">
              Get Started <ArrowRight className="h-4 w-4" />
            </Link>
            <PublicSupportButton
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[var(--public-line)] text-sm text-[var(--public-muted)] hover:border-[var(--public-accent)]"
              label="Ask a question"
            />
          </aside>
        </div>
      </section>
      </main>
    </PublicSiteShell>
  );
}
