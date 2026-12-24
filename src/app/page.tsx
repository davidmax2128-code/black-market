import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import {
  ArrowDown,
  ArrowRight,
  Clock3,
  FolderKanban,
  Headset,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getOptionalEnv } from "@/lib/env";
import { PublicSiteShell } from "@/components/public/PublicSiteShell";
import { PublicSupportButton } from "@/components/public/PublicSupportButton";
import {
  PricingExplorer,
  type PublicCatalogPackage,
  type PublicCatalogProduct,
} from "@/components/public/PricingExplorer";
import styles from "@/components/public/PublicSite.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Black Market Digital Studio | Turning Vision Into Technology",
  description:
    "We turn ideas into thoughtful websites, useful software, and polished digital experiences. Explore Black Market services and start a project.",
};

interface ProductPackageRow extends PublicCatalogPackage {
  product_id: string;
}

const getPublishedCatalog = unstable_cache(
  async (): Promise<PublicCatalogProduct[]> => {
    const adminClient = createSupabaseAdminClient();
    const { data: products, error: productsError } = await adminClient
      .from("products")
      .select("id, slug, name, description, price_cents, delivery_days")
      .eq("is_published", true)
      .order("name")
      .returns<Omit<PublicCatalogProduct, "packages">[]>();

    if (productsError) throw new Error(productsError.message);
    if (!products?.length) return [];

    const { data: packages, error: packagesError } = await adminClient
      .from("product_packages")
      .select("id, product_id, name, description, price_cents, delivery_days")
      .eq("is_published", true)
      .in(
        "product_id",
        products.map((product) => product.id)
      )
      .order("sort_order")
      .returns<ProductPackageRow[]>();

    if (packagesError) throw new Error(packagesError.message);

    const packagesByProduct = new Map<string, PublicCatalogPackage[]>();
    for (const productPackage of packages ?? []) {
      const current = packagesByProduct.get(productPackage.product_id) ?? [];
      current.push({
        id: productPackage.id,
        name: productPackage.name,
        description: productPackage.description,
        price_cents: productPackage.price_cents,
        delivery_days: productPackage.delivery_days,
      });
      packagesByProduct.set(productPackage.product_id, current);
    }

    return products.map((product) => ({
      ...product,
      packages: packagesByProduct.get(product.id) ?? [],
    }));
  },
  ["public-product-catalog"],
  { revalidate: 300 }
);

const processSteps = [
  {
    number: "01",
    title: "Tell us your idea",
    description: "Start with a goal, a sketch, or a challenge.",
    icon: ArrowRight,
  },
  {
    number: "02",
    title: "Shape the solution",
    description: "Align on the scope and the right next steps.",
    icon: FolderKanban,
  },
  {
    number: "03",
    title: "Build together",
    description: "Track updates and collaborate in your workspace.",
    icon: ShieldCheck,
  },
  {
    number: "04",
    title: "Keep it connected",
    description: "Keep the conversation connected to the project.",
    icon: Clock3,
  },
];

const faqItems = [
  [
    "How does a project get started?",
    "Send a short description through the contact form. We will follow up to understand your goals and discuss fit, scope, and next steps.",
  ],
  [
    "How much will my project cost?",
    "Pricing depends on requirements and delivery scope. You receive a written estimate and agreed milestones before work begins.",
  ],
  [
    "Can I follow progress online?",
    "Customer accounts provide a secure place to review project updates, files, and support conversations when your workspace is set up.",
  ],
  [
    "Do you work with existing products?",
    "Yes. Share the current state and what you want to improve, and we can discuss a focused next step.",
  ],
];

export default async function HomePage() {
  let products: PublicCatalogProduct[] = [];
  let catalogUnavailable = false;
  const env = getOptionalEnv();

  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error(
      "Public product catalog is unavailable because server-side Supabase configuration is missing."
    );
    catalogUnavailable = true;
  } else {
    try {
      products = await getPublishedCatalog();
    } catch (error) {
      console.error(
        "Public product catalog query failed:",
        error instanceof Error ? error.message : "Unknown catalog error."
      );
      catalogUnavailable = true;
    }
  }

  return (
    <PublicSiteShell
      services={products.map(({ name, slug }) => ({ name, slug }))}
    >
      <main className={styles.main}>
        <section id="top" className={styles.hero}>
          <div className={`${styles.wrap} ${styles.stage}`}>
            <div className={styles.intro}>
              <p className={styles.eyebrow}>Digital products, thoughtfully built</p>
              <h1 className={styles.heroTitle}>
                Turning Your Ideas
                <br />
                <span>Into Digital Reality.</span>
              </h1>
              <p className={styles.heroCopy}>
                From stunning websites and powerful Windows applications to
                intelligent software solutions, we transform your ideas into
                reality.
              </p>
              <div className={styles.actions}>
                <a className={styles.primary} href="#pricing">
                  See pricing <ArrowDown aria-hidden="true" />
                </a>
                <a className={styles.quiet} href="#how">
                  How it works <ArrowRight aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className={styles.art}>
              <div className={styles.artGlow} aria-hidden="true" />
              <Image
                className={styles.artImage}
                src="/assets/workstation.webp"
                width={1100}
                height={880}
                preload
                fetchPriority="high"
                sizes="(max-width: 740px) 96vw, 55vw"
                alt="Graphite workstation with a glowing red code symbol on its CRT monitor"
              />
              <code className={styles.terminal} aria-hidden="true">
                &gt; Black Market / Digital Studio
              </code>
            </div>
          </div>
          <div className={styles.trust}>
            <ul className={`${styles.wrap} ${styles.trustList}`}>
              <li className={styles.trustItem}>
                <Clock3 aria-hidden="true" />
                <span>
                  Current services
                  <small>From the live catalogue</small>
                </span>
              </li>
              <li className={styles.trustItem}>
                <ShieldCheck aria-hidden="true" />
                <span>
                  Secure sign-in
                  <small>Customer access</small>
                </span>
              </li>
              <li className={styles.trustItem}>
                <FolderKanban aria-hidden="true" />
                <span>
                  Project collaboration
                  <small>Updates in your workspace</small>
                </span>
              </li>
              <li className={styles.trustItem}>
                <Headset aria-hidden="true" />
                <span>
                  Direct support
                  <small>Contact the studio</small>
                </span>
              </li>
            </ul>
          </div>
        </section>

        <PricingExplorer
          products={products}
          unavailable={catalogUnavailable}
        />

        <section id="how" className={styles.band}>
          <div className={styles.wrap}>
            <p className={styles.sectionIndex}>
              <strong>02</strong> / How it works
            </p>
            <h2 className={styles.sectionTitle}>Think Big. Build Smart. Go Beyond.</h2>
            <ol className={styles.steps}>
              {processSteps.map(({ number, title, description, icon: Icon }) => (
                <li className={styles.step} key={number}>
                  <Icon className={styles.stepIcon} aria-hidden="true" />
                  <span className={styles.stepNumber}>{number}</span>
                  <h3 className={styles.stepTitle}>{title}</h3>
                  <p>{description}</p>
                </li>
              ))}
            </ol>
            <Link className={styles.quiet} href="/services">
              Preview our services <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>

        <section id="faq" className={`${styles.band} ${styles.faqBand}`}>
          <div className={`${styles.wrap} ${styles.split}`}>
            <div>
              <p className={styles.sectionIndex}>
                <strong>03</strong> / FAQ
              </p>
              <h2 className={styles.sectionTitle}>A few useful answers.</h2>
              <PublicSupportButton
                className={`${styles.quiet} ${styles.supportLink}`}
                label="Contact support"
              />
            </div>
            <div className={styles.questions}>
              {faqItems.map(([question, answer]) => (
                <details className={styles.question} key={question}>
                  <summary>{question}</summary>
                  <p>{answer}</p>
                </details>
              ))}
              <PublicSupportButton
                className={styles.inline}
                label="View support options"
              />
            </div>
          </div>
        </section>

        <section className={styles.closeBand}>
          <div className={`${styles.wrap} ${styles.closeRow}`}>
            <h2 className={styles.closeTitle}>Ready when you are.</h2>
            <Link className={styles.primary} href="/customer/login">
              Sign in <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}
