import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Code2,
  Layers3,
  Monitor,
  Sparkles,
} from "lucide-react";
import { unstable_cache } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ContactForm } from "@/components/public/ContactForm";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { getOptionalEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Black Market Digital Studio | Turning Vision Into Technology",
  description:
    "We turn ideas into thoughtful websites, useful software, and polished digital experiences. Explore Black Market services and start a project.",
};

interface PublishedProduct {
  slug: string;
  name: string;
  description: string;
  price_cents: number;
}

const getPublishedProducts = unstable_cache(
  async (): Promise<PublishedProduct[]> => {
    const { data, error } = await createSupabaseAdminClient()
      .from("products")
      .select("slug, name, description, price_cents")
      .eq("is_published", true)
      .order("name")
      .limit(3)
      .returns<PublishedProduct[]>();

    if (error) throw new Error(error.message);
    return data ?? [];
  },
  ["public-product-catalog"],
  { revalidate: 300 }
);

function formatPrice(priceCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(priceCents / 100);
}

function HeroArtwork() {
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto aspect-[1.08] w-full max-w-[600px] [perspective:1200px]"
    >
      <div className="absolute inset-[12%] rounded-full bg-[#1677FF]/15 blur-[80px]" />
      <div className="absolute inset-[23%] rounded-full bg-[#8B5CF6]/15 blur-[70px]" />

      <div className="absolute left-[8%] top-[15%] hidden w-[31%] -rotate-6 rounded-2xl border border-white/10 bg-[#101827]/90 p-3 shadow-2xl sm:block">
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#8B5CF6]" />
          <span className="ml-auto h-1 w-8 rounded-full bg-white/15" />
        </div>
        <div className="mt-4 h-14 rounded-lg border border-white/5 bg-gradient-to-br from-[#1677FF]/35 via-[#8B5CF6]/20 to-transparent" />
        <div className="mt-3 h-1.5 w-3/4 rounded-full bg-white/20" />
        <div className="mt-2 h-1.5 w-1/2 rounded-full bg-white/10" />
      </div>

      <div className="absolute right-[3%] top-[22%] hidden w-[30%] rotate-6 rounded-2xl border border-[#22D3EE]/20 bg-[#101827]/95 p-4 shadow-2xl sm:block">
        <div className="flex items-center justify-between">
          <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-[#94A3B8]">
            Project pulse
          </span>
          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
        </div>
        <div className="mt-4 flex h-12 items-end gap-1.5">
          {[35, 54, 42, 72, 58, 88, 66].map((height, index) => (
            <span
              key={index}
              className="flex-1 rounded-t-sm bg-gradient-to-t from-[#1677FF]/60 to-[#22D3EE]"
              style={{ height: `${height}%` }}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between text-[9px] text-[#94A3B8]">
          <span>Thoughtful design</span>
          <span className="text-[#22D3EE]">In progress</span>
        </div>
      </div>

      <div className="absolute left-1/2 top-[52%] w-[82%] -translate-x-1/2 -translate-y-1/2 [transform-style:preserve-3d]">
        <div className="relative z-10 mx-auto h-[55%] w-[78%] rounded-t-[18px] border border-white/20 bg-gradient-to-br from-[#334155] via-[#111827] to-[#020617] p-[2.4%] shadow-[0_35px_80px_rgba(0,0,0,0.65)] [transform:rotateY(-16deg)_rotateX(5deg)]">
          <div className="relative h-full overflow-hidden rounded-t-[10px] border border-white/10 bg-[#070B14] p-[6%]">
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_55%_20%,rgba(34,211,238,0.18),transparent_58%),radial-gradient(ellipse_at_80%_80%,rgba(139,92,246,0.2),transparent_55%)]" />
            <div className="relative flex h-full flex-col">
              <div className="flex items-center justify-between border-b border-white/10 pb-[4%]">
                <span className="text-[clamp(7px,1vw,11px)] font-extrabold tracking-[0.22em] text-white">
                  Black Market
                </span>
                <div className="flex gap-2">
                  <span className="h-1 w-5 rounded-full bg-white/20" />
                  <span className="h-1 w-5 rounded-full bg-white/20" />
                  <span className="h-1 w-5 rounded-full bg-[#22D3EE]/70" />
                </div>
              </div>
              <div className="my-auto grid grid-cols-[1.1fr_0.9fr] items-center gap-[5%]">
                <div>
                  <div className="h-2 w-4/5 rounded-full bg-white/80" />
                  <div className="mt-2 h-1.5 w-3/5 rounded-full bg-white/25" />
                  <div className="mt-4 h-4 w-2/5 rounded-full bg-[#1677FF] shadow-[0_0_22px_rgba(22,119,255,0.55)]" />
                </div>
                <div className="relative aspect-square rounded-[24%] border border-[#22D3EE]/25 bg-gradient-to-br from-[#1677FF]/30 to-[#8B5CF6]/25">
                  <div className="absolute inset-[19%] rotate-45 rounded-[22%] border border-white/25 bg-white/[0.04]" />
                  <div className="absolute inset-[34%] rounded-full bg-[#22D3EE]/70 blur-md" />
                </div>
              </div>
              <div className="flex gap-[3%]">
                <span className="h-1 w-1/4 rounded-full bg-white/20" />
                <span className="h-1 w-1/5 rounded-full bg-white/10" />
                <span className="h-1 w-1/6 rounded-full bg-white/10" />
              </div>
            </div>
          </div>
          <span className="absolute left-1/2 top-1 h-1 w-1 -translate-x-1/2 rounded-full bg-white/40" />
        </div>
        <div className="relative mx-auto -mt-[1px] h-[13%] w-[96%] rounded-b-[24px] border border-white/20 bg-gradient-to-b from-[#94A3B8] via-[#334155] to-[#111827] shadow-[0_30px_55px_rgba(0,0,0,0.55)] [clip-path:polygon(5%_0,95%_0,100%_78%,94%_100%,6%_100%,0_78%)] [transform:rotateY(-16deg)_rotateX(5deg)]">
          <div className="absolute left-[39%] top-[10%] h-[16%] w-[22%] rounded-b-md bg-[#020617]/60" />
          <div className="absolute inset-x-[8%] bottom-[21%] h-px bg-white/20" />
        </div>
      </div>

      <div className="absolute bottom-[10%] left-[12%] flex items-center gap-2 rounded-full border border-white/10 bg-[#101827]/90 px-3 py-2 shadow-xl">
        <Sparkles className="h-3.5 w-3.5 text-[#22D3EE]" />
        <span className="text-[10px] font-medium text-white/75">Ideas, made real</span>
      </div>
    </div>
  );
}

export default async function HomePage() {
  let products: PublishedProduct[] = [];
  let catalogUnavailable = false;
  const env = getOptionalEnv();

  if (
    !env.NEXT_PUBLIC_SUPABASE_URL ||
    !env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    console.error(
      "Public product catalog is unavailable because server-side Supabase configuration is missing."
    );
    catalogUnavailable = true;
  } else {
    try {
      products = await getPublishedProducts();
    } catch (error) {
      console.error(
        "Public product catalog query failed:",
        error instanceof Error ? error.message : "Unknown catalog error."
      );
      catalogUnavailable = true;
    }
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[#070B14] text-[#F8FAFC]">
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#070B14]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-5 px-5 sm:px-8">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-3 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22D3EE]"
            aria-label="Black Market Digital Studio home"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#22D3EE]/25 bg-gradient-to-br from-[#1677FF]/30 to-[#8B5CF6]/20 text-sm font-black text-[#22D3EE]">
              BM
            </span>
            <span>
              <span className="block text-xs font-extrabold tracking-[0.22em]">
                Black Market
              </span>
              <span className="block text-[9px] font-medium uppercase tracking-[0.17em] text-[#94A3B8]">
                Digital Studio
              </span>
            </span>
          </Link>

          <nav
            aria-label="Main navigation"
            className="hidden items-center gap-6 text-sm text-[#94A3B8] lg:flex"
          >
            <a className="transition-colors hover:text-white" href="#services">
              Services
            </a>
            <a className="transition-colors hover:text-white" href="#work">
              Work
            </a>
            <a className="transition-colors hover:text-white" href="#software">
              Software
            </a>
            <a className="transition-colors hover:text-white" href="#pricing">
              Pricing
            </a>
            <a className="transition-colors hover:text-white" href="#contact">
              Contact
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/customer/login"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 text-xs font-semibold transition-colors hover:border-[#22D3EE]/40 hover:bg-[#22D3EE]/[0.08] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22D3EE] sm:px-5 sm:text-sm"
            >
              Sign in
              <ArrowUpRight className="h-4 w-4 text-[#22D3EE]" />
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <nav
        aria-label="Mobile page navigation"
        className="flex gap-5 overflow-x-auto border-b border-white/[0.07] bg-[#070B14] px-5 py-3 text-xs text-[#CBD5E1] lg:hidden"
      >
        {[
          ["Services", "#services"],
          ["Work", "#work"],
          ["Software", "#software"],
          ["Approach", "#approach"],
          ["Pricing", "#pricing"],
          ["FAQ", "#faq"],
          ["Contact", "#contact"],
        ].map(([label, href]) => (
          <a
            key={href}
            className="shrink-0 rounded-sm transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#22D3EE]"
            href={href}
          >
            {label}
          </a>
        ))}
      </nav>

      <section className="relative mx-auto grid min-h-[calc(100svh-4.5rem)] max-w-7xl items-center gap-4 px-5 py-12 sm:px-8 lg:grid-cols-[0.92fr_1.08fr] lg:py-16">
        <div className="relative z-10 max-w-2xl">
          <p className="inline-flex items-center gap-2 rounded-full border border-[#22D3EE]/20 bg-[#22D3EE]/[0.06] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#22D3EE] sm:text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22D3EE]" />
            Digital products, thoughtfully built
          </p>
          <h1 className="mt-7 text-[clamp(2.7rem,7vw,5.6rem)] font-semibold leading-[0.98] tracking-[-0.055em]">
            Turning Vision
            <span className="mt-2 block bg-gradient-to-r from-[#22D3EE] via-[#3B91FF] to-[#8B5CF6] bg-clip-text text-transparent">
              Into Technology.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-[#94A3B8] sm:text-lg sm:leading-8">
            From stunning websites and powerful Windows applications to
            intelligent software solutions, we transform your ideas into
            reality.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a
              href="#services"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#1677FF] px-5 text-sm font-semibold shadow-[0_10px_35px_rgba(22,119,255,0.24)] transition hover:bg-[#3B91FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22D3EE]"
            >
              Explore Services
              <ArrowRight className="h-4 w-4" />
            </a>
            <a
              href="#software"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-5 text-sm font-semibold transition hover:border-white/30 hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22D3EE]"
            >
              Browse Software
              <ArrowDown className="h-4 w-4 text-[#22D3EE]" />
            </a>
            <Link
              href="/customer/register"
              className="inline-flex min-h-12 items-center justify-center rounded-xl px-3 text-sm font-semibold text-[#94A3B8] transition hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22D3EE]"
            >
              Start a Project
            </Link>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#94A3B8]">
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              Built around your goals
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-[#8B5CF6]" />
              Clear project collaboration
            </span>
          </div>
        </div>

        <div className="relative -mx-4 mt-2 sm:mx-0 lg:mt-0">
          <HeroArtwork />
        </div>
        <div className="pointer-events-none absolute -left-48 top-1/3 h-96 w-96 rounded-full bg-[#1677FF]/[0.07] blur-[100px]" />
      </section>

      <section
        id="services"
        className="scroll-mt-24 border-y border-white/[0.06] bg-[#0B1120]/70"
      >
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              WHAT WE DO
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Thoughtful work, from first idea to final detail.
            </h2>
            <p className="mt-4 leading-7 text-[#94A3B8]">
              Practical digital services for people with something they want
              to bring into the world.
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              {
                icon: Monitor,
                title: "Web experiences",
                description:
                  "Clear, responsive websites that make it easy for people to understand what you offer.",
                accent: "text-[#22D3EE]",
              },
              {
                icon: Code2,
                title: "Custom software",
                description:
                  "Purpose-built applications that turn everyday workflows into simpler digital tools.",
                accent: "text-[#8B5CF6]",
              },
              {
                icon: Layers3,
                title: "Digital creative",
                description:
                  "Polished presentations and visual assets that help your ideas land with confidence.",
                accent: "text-[#3B91FF]",
              },
            ].map(({ icon: Icon, title, description, accent }) => (
              <article
                key={title}
                className="group rounded-2xl border border-white/[0.08] bg-[#101827]/85 p-6 transition duration-200 hover:-translate-y-1 hover:border-white/20 hover:bg-[#172238]"
              >
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] ${accent}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-6 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
                  {description}
                </p>
                <a
                  className="mt-5 inline-flex items-center gap-2 text-xs font-semibold text-[#F8FAFC]/75 transition group-hover:text-[#22D3EE]"
                  href="#software"
                >
                  Explore the studio
                  <ArrowRight className="h-3.5 w-3.5" />
                </a>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="work" className="scroll-mt-24">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              WORK &amp; CAPABILITIES
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Made for the way your business works.
            </h2>
            <p className="mt-4 leading-7 text-[#94A3B8]">
              A snapshot of the kinds of digital outcomes we design and build.
              We share named client case studies only with permission.
            </p>
          </div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              {
                category: "WEB EXPERIENCES",
                title: "A clearer path to conversion",
                detail: "Responsive marketing sites, landing pages, and customer journeys.",
                color: "from-[#1677FF]/40 to-[#22D3EE]/10",
              },
              {
                category: "BUSINESS SOFTWARE",
                title: "Less friction in daily work",
                detail: "Purpose-built dashboards, portals, and workflow applications.",
                color: "from-[#8B5CF6]/40 to-[#1677FF]/10",
              },
              {
                category: "DIGITAL OPERATIONS",
                title: "Connected tools and teams",
                detail: "Integrations, admin systems, and clear operational interfaces.",
                color: "from-[#22D3EE]/35 to-[#8B5CF6]/10",
              },
            ].map((item) => (
              <article
                key={item.category}
                className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101827]/80"
              >
                <div className={`h-36 bg-gradient-to-br ${item.color} p-5`}>
                  <span className="inline-flex rounded-full border border-white/20 bg-[#070B14]/45 px-3 py-1 text-[10px] font-semibold tracking-[0.16em] text-white">
                    {item.category}
                  </span>
                  <div className="mt-7 grid grid-cols-3 gap-2" aria-hidden="true">
                    <span className="h-7 rounded-lg border border-white/20 bg-white/10" />
                    <span className="h-7 rounded-lg border border-white/20 bg-white/15" />
                    <span className="h-7 rounded-lg border border-white/20 bg-white/10" />
                  </div>
                </div>
                <div className="p-5">
                  <h3 className="font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
                    {item.detail}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="software" className="scroll-mt-24">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
                SOFTWARE &amp; SERVICES
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Explore what we can build together.
              </h2>
            </div>
            <Link
              href="/customer/login"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#22D3EE] transition hover:text-white"
            >
              Customer sign in
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {catalogUnavailable ? (
            <p
              role="status"
              className="mt-8 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] p-4 text-sm text-amber-100/85"
            >
              The live catalog is temporarily unavailable. Please try again
              later or contact the studio about a custom project.
            </p>
          ) : products.length ? (
            <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product, index) => (
                <article
                  key={product.slug}
                  className="rounded-2xl border border-white/[0.08] bg-[#101827]/80 p-6 transition-colors hover:border-[#22D3EE]/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#94A3B8]">
                      {index === 0 ? "Featured service" : "Studio service"}
                    </span>
                    <span className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-[#22D3EE]">
                      {index === 0 ? (
                        <Monitor className="h-4 w-4" />
                      ) : index === 1 ? (
                        <Code2 className="h-4 w-4" />
                      ) : (
                        <Layers3 className="h-4 w-4" />
                      )}
                    </span>
                  </div>
                  <h3 className="mt-6 text-xl font-semibold">{product.name}</h3>
                  <p className="mt-2 min-h-12 text-sm leading-6 text-[#94A3B8]">
                    {product.description}
                  </p>
                  <div className="mt-6 flex items-end justify-between gap-4">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.15em] text-[#94A3B8]">
                        Starting at
                      </p>
                      <p className="mt-1 text-lg font-semibold">
                        {formatPrice(product.price_cents)}
                      </p>
                    </div>
                    <Link
                      href="/customer/login"
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-white/[0.06] px-3 text-xs font-semibold transition hover:bg-[#1677FF]"
                    >
                      View in workspace
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-8 rounded-xl border border-white/10 bg-white/[0.03] p-5 text-sm text-[#94A3B8]">
              The catalog is being prepared. You can still create an account
              and tell us about your project.
            </p>
          )}
        </div>
      </section>

      <section
        id="approach"
        className="scroll-mt-24 border-y border-white/[0.06] bg-gradient-to-br from-[#0B1120] via-[#101827] to-[#0B1120]"
      >
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 md:grid-cols-[0.8fr_1.2fr] md:items-center lg:py-24">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              HOW WE WORK
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Think Big.
              <br />
              Build Smart.
              <br />
              Go Beyond.
            </h2>
            <p className="mt-5 max-w-md text-sm leading-7 text-[#94A3B8]">
              Share what you have in mind, follow progress in your own
              workspace, and keep the conversation connected to the project.
            </p>
          </div>
          <ol className="grid gap-3 sm:grid-cols-3">
            {[
              ["01", "Tell us your idea", "Start with a goal, a sketch, or a challenge."],
              ["02", "Shape the solution", "Align on the scope and the right next steps."],
              ["03", "Build together", "Track updates and collaborate in your workspace."],
            ].map(([number, title, detail]) => (
              <li
                key={number}
                className="rounded-2xl border border-white/[0.08] bg-[#070B14]/45 p-5"
              >
                <span className="text-xs font-semibold tracking-[0.16em] text-[#22D3EE]">
                  {number}
                </span>
                <h3 className="mt-5 font-semibold">{title}</h3>
                <p className="mt-2 text-xs leading-5 text-[#94A3B8]">{detail}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="pricing" className="scroll-mt-24 border-y border-white/[0.06]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              PRICING &amp; ENGAGEMENT
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Clear scope before work begins.
            </h2>
            <p className="mt-4 leading-7 text-[#94A3B8]">
              Every project is scoped around its requirements. We agree on
              deliverables, milestones, and a written quote before kickoff.
            </p>
          </div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              ["Fixed-scope build", "A defined outcome, timeline, and price for a focused project."],
              ["Phased delivery", "A larger product broken into reviewable, budget-aware milestones."],
              ["Ongoing partnership", "Planned design and engineering support for evolving needs."],
            ].map(([title, detail]) => (
              <article key={title} className="rounded-2xl border border-white/[0.08] bg-[#101827]/80 p-6">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-3 min-h-12 text-sm leading-6 text-[#94A3B8]">{detail}</p>
                <p className="mt-5 border-t border-white/10 pt-4 text-xs font-semibold text-[#22D3EE]">
                  Scoped to your project
                </p>
              </article>
            ))}
          </div>
          <a
            href="#contact"
            className="mt-7 inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#1677FF] px-4 text-sm font-semibold text-white hover:bg-[#3B91FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22D3EE]"
          >
            Request a project estimate <ArrowRight className="h-4 w-4" />
          </a>
        </div>
      </section>

      <section id="testimonials" className="scroll-mt-24">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
          <div className="rounded-2xl border border-white/[0.08] bg-[#101827]/65 p-7 sm:p-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              CLIENT STORIES
            </p>
            <h2 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              Good work starts with a good conversation.
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#94A3B8]">
              We are preparing permissioned client stories. Until then, we
              would rather share our process than publish unattributed or
              unverified testimonials.
            </p>
            <a href="#contact" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#22D3EE] hover:text-white">
              Tell us what you need <ArrowRight className="h-4 w-4" />
            </a>
          </div>
        </div>
      </section>

      <section id="faq" className="scroll-mt-24 border-y border-white/[0.06] bg-[#0B1120]/70">
        <div className="mx-auto max-w-4xl px-5 py-20 sm:px-8 lg:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
            FAQ
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            A few useful answers.
          </h2>
          <div className="mt-8 divide-y divide-white/10">
            {[
              ["How does a project get started?", "Send a short description through the contact form. We will follow up to understand your goals and discuss fit, scope, and next steps."],
              ["How much will my project cost?", "Pricing depends on requirements and delivery scope. You receive a written estimate and agreed milestones before work begins."],
              ["Can I follow progress online?", "Customer accounts provide a secure place to review project updates, files, and support conversations when your workspace is set up."],
              ["Do you work with existing products?", "Yes. Share the current state and what you want to improve, and we can discuss a focused next step."],
            ].map(([question, answer]) => (
              <details key={question} className="group py-5">
                <summary className="cursor-pointer list-none text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#22D3EE]">
                  <span className="flex items-center justify-between gap-4">
                    {question}
                    <span aria-hidden="true" className="text-[#22D3EE] transition-transform group-open:rotate-45">+</span>
                  </span>
                </summary>
                <p className="mt-3 max-w-3xl text-sm leading-6 text-[#94A3B8]">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="contact" className="scroll-mt-24">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:py-24">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              CONTACT THE STUDIO
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Tell us what you have in mind.
            </h2>
            <p className="mt-4 max-w-md text-sm leading-7 text-[#94A3B8]">
              Share the challenge, the idea, or the question. We will use your
              details only to reply to this inquiry.
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#101827]/80 p-5 sm:p-7">
            <ContactForm />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
        <div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-[#22D3EE]/20 bg-[radial-gradient(ellipse_at_90%_15%,rgba(22,119,255,0.18),transparent_50%),linear-gradient(120deg,#101827,#0B1120)] p-7 sm:p-10 md:flex-row md:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#22D3EE]">
              YOUR NEXT IDEA STARTS HERE
            </p>
            <h2 className="mt-3 max-w-2xl text-2xl font-semibold sm:text-3xl">
              Let&apos;s turn your vision into something real.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#94A3B8]">
              Create a customer workspace to explore services and follow your
              project.
            </p>
          </div>
          <Link
            href="/customer/register"
            className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-[#1677FF] px-5 text-sm font-semibold transition hover:bg-[#3B91FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#22D3EE]"
          >
            Create an account
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-white/[0.07] bg-[#070B14]">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-7 text-xs text-[#94A3B8] sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>&copy; {new Date().getFullYear()} Black Market Digital Studio.</p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            <a className="transition hover:text-white" href="#faq">
              FAQ
            </a>
            <a className="transition hover:text-white" href="#contact">
              Contact
            </a>
            <Link className="transition hover:text-white" href="/customer/login">
              Customer sign in
            </Link>
            <Link className="transition hover:text-white" href="/worker/login">
              Worker sign in
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
