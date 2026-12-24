"use client";

import { useState } from "react";
import { ArrowRight, CircleHelp } from "lucide-react";
import Link from "next/link";
import { Dialog } from "@/components/ui/Dialog";
import { useOpenPublicSupport } from "@/components/public/PublicSiteShell";
import styles from "./PublicSite.module.css";

export interface PublicCatalogPackage {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  delivery_days: number | null;
}

export interface PublicCatalogProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  delivery_days: number | null;
  packages: PublicCatalogPackage[];
}

const suggestedServices = [
  {
    name: "Website Creation",
    description: "Custom website design and development.",
  },
  {
    name: "EXE Application",
    description: "Windows desktop application development.",
  },
  {
    name: "PPT Making",
    description: "Professional presentation creation.",
  },
];

function formatPrice(priceCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(priceCents / 100);
}

export function PricingExplorer({
  products,
  unavailable,
}: {
  products: PublicCatalogProduct[];
  unavailable: boolean;
}) {
  const [selectedId, setSelectedId] = useState(products[0]?.id ?? "");
  const [selectedPackageId, setSelectedPackageId] = useState("");
  const [calculationOpen, setCalculationOpen] = useState(false);
  const openSupport = useOpenPublicSupport();
  const selectedProduct =
    products.find((product) => product.id === selectedId) ?? products[0];
  const selectedPackage = selectedProduct?.packages.find(
    (item) => item.id === selectedPackageId
  );
  const selectedPrice =
    selectedPackage?.price_cents ??
    selectedProduct?.price_cents ??
    0;

  function selectProduct(productId: string) {
    setSelectedId(productId);
    setSelectedPackageId("");
  }

  return (
    <section id="pricing" className={styles.band}>
      <div className={styles.wrap}>
        <p className={styles.sectionIndex}>
          <strong>01</strong> / Pricing
        </p>
        <div className={styles.sectionRow}>
          <h2 className={styles.sectionTitle}>Choose your service</h2>
          <button
            type="button"
            className={styles.helpButton}
            onClick={() => setCalculationOpen(true)}
          >
            <CircleHelp aria-hidden="true" />
            How is this calculated?
          </button>
        </div>

        {unavailable ? (
          <>
            <p className={styles.catalogNotice} role="status">
              Live prices cannot be loaded right now. Contact us to confirm
              current availability and pricing.
            </p>
            <h3 className={styles.suggestedHeading}>Explore our service options</h3>
            <div className={styles.suggestedGrid}>
              {suggestedServices.map((service) => (
                <article className={styles.suggestedCard} key={service.name}>
                  <h3>{service.name}</h3>
                  <p>{service.description}</p>
                  <button
                    type="button"
                    aria-label={`Ask about ${service.name}`}
                    onClick={() => openSupport(service.name)}
                  >
                    Ask about this service <ArrowRight aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          </>
        ) : products.length ? (
          <>
            <div className={styles.plans} role="group" aria-label="Choose a service">
              {products.map((product) => {
                const isSelected = product.id === selectedProduct?.id;
                return (
                  <article
                    key={product.id}
                    className={`${styles.plan} ${isSelected ? styles.planSelected : ""}`}
                  >
                    <button
                      type="button"
                      className={styles.planSelect}
                      aria-pressed={isSelected}
                      onClick={() => selectProduct(product.id)}
                    >
                      <span className={styles.planTop}>
                        <span className={styles.tag}>Published service</span>
                      </span>
                      <span className={styles.planName}>{product.name}</span>
                      <span className={styles.price}>
                        {formatPrice(product.price_cents)}
                      </span>
                      <span className={styles.planDescription}>
                        {product.description}
                      </span>
                    </button>
                    <Link
                      href={`/services/${product.slug}`}
                      className={styles.detailLink}
                    >
                      Details <ArrowRight aria-hidden="true" />
                    </Link>
                  </article>
                );
              })}
            </div>

            {selectedProduct && (
              <div className={styles.selectedSummary} aria-live="polite">
                <div>
                  <span className={styles.summaryLabel}>Selected service</span>
                  <strong>{selectedProduct.name}</strong>
                </div>
                <div>
                  <span className={styles.summaryLabel}>Current price</span>
                  <strong>{formatPrice(selectedPrice)}</strong>
                </div>
                {selectedProduct.packages.length > 0 && (
                  <fieldset className={styles.packagePicker}>
                    <legend>Available packages</legend>
                    <button
                      type="button"
                      className={`${styles.packageOption} ${selectedPackageId === "" ? styles.packageOptionSelected : ""}`}
                      aria-pressed={selectedPackageId === ""}
                      onClick={() => setSelectedPackageId("")}
                    >
                      Starting price
                    </button>
                    {selectedProduct.packages.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`${styles.packageOption} ${selectedPackageId === item.id ? styles.packageOptionSelected : ""}`}
                        aria-pressed={selectedPackageId === item.id}
                        onClick={() => setSelectedPackageId(item.id)}
                      >
                        {item.name} · {formatPrice(item.price_cents)}
                      </button>
                    ))}
                  </fieldset>
                )}
                <div className={styles.summaryActions}>
                  <Link
                    className={styles.primary}
                    href={`/customer/register?service=${encodeURIComponent(selectedProduct.slug)}`}
                  >
                    Get started <ArrowRight aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    className={styles.inline}
                    onClick={() => openSupport()}
                  >
                    Request a quote
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <p className={styles.catalogNotice} role="status">
            No published services are available yet.
          </p>
        )}

        <Dialog
          open={calculationOpen}
          onClose={() => setCalculationOpen(false)}
          title="How pricing works"
          className={styles.dialog}
          overlayClassName={styles.dialogOverlay}
        >
          <div className={styles.dialogContent}>
            <p>
              Prices shown here come from the published service catalogue.
              Available packages use their published prices. We confirm a
              written project quote before work begins.
            </p>
          </div>
        </Dialog>
      </div>
    </section>
  );
}
