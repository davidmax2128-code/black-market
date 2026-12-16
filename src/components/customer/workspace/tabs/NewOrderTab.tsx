"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Loader2, Search, Sparkles, WalletCards } from "lucide-react";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";
import { getMissingOrderRequirements, money } from "../workspace-model";
import type { Product, WorkspaceData } from "../workspace-model";
import { Field, Panel } from "../shared";

export function NewOrder({
  data,
  busy,
  selectedProduct,
  selectedProductId,
  setSelectedProductId,
  serviceType,
  setServiceType,
  serviceDetails,
  setServiceDetails,
  updateServiceDetail,
  quantity,
  setQuantity,
  orderTotal,
  submitOrder,
}: {
  data: WorkspaceData;
  busy: boolean;
  selectedProduct?: Product;
  selectedProductId: string;
  setSelectedProductId: (value: string) => void;
  serviceType: string;
  setServiceType: (value: string) => void;
  serviceDetails: Record<string, string>;
  setServiceDetails: (value: Record<string, string>) => void;
  updateServiceDetail: (name: string, value: string) => void;
  quantity: number | "";
  setQuantity: (value: number | "") => void;
  orderTotal: number;
  submitOrder: (event: React.FormEvent<HTMLFormElement>) => void;
}) {
  const [productSearch, setProductSearch] = useState("");
  const [orderStep, setOrderStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const { reducedMotion: reduceMotion, triggerHaptic } = useMotionSafe();
  const visibleProducts = data.products.filter((product) =>
    `${product.name} ${product.description}`
      .toLocaleLowerCase()
      .includes(productSearch.trim().toLocaleLowerCase())
  );
  function reviewOrder() {
    if (!selectedProduct) {
      setStepError("Choose a published service to continue.");
      return;
    }
    if (selectedProduct.price_cents < 0) {
      setStepError(
        "This service has an invalid price. Choose another service or contact support."
      );
      return;
    }
    const missing = getMissingOrderRequirements(serviceType, serviceDetails, quantity);
    if (missing.length) {
      setStepError(
        missing.includes("quantity")
          ? "Choose a quantity of at least one."
          : "Complete the required project details before reviewing."
      );
      return;
    }
    setStepError(null);
    setOrderStep(3);
  }

  return (
    <div className="customer-order-builder">
      <ol className="customer-order-stepper" aria-label="Order steps">
        {["Choose service", "Requirements", "Review"].map((label, index) => (
          <li
            key={label}
            className={index + 1 <= orderStep ? "is-current" : ""}
            aria-current={index + 1 === orderStep ? "step" : undefined}
          >
            <span>{index + 1}</span>
            <small>{label}</small>
          </li>
        ))}
      </ol>

      {orderStep === 1 && (
        <>
          <label className="customer-field customer-product-search">
            <span>Find a product or service</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="search"
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
                placeholder="Search the live catalog"
                aria-label="Search products and services"
              />
            </span>
          </label>
          <div className="customer-service-grid">
            {visibleProducts.map((product) => (
              <motion.button
                type="button"
                key={product.id}
                whileHover={
                  reduceMotion ? undefined : { y: -5, rotateX: 1.5, rotateY: -1.5 }
                }
                transition={
                  reduceMotion
                    ? { duration: MOTION_TOKENS.duration.instant }
                    : MOTION_TOKENS.spring.card
                }
                onClick={() => {
                  setSelectedProductId(product.id);
                  setServiceType(product.slug);
                  setServiceDetails({});
                  setQuantity("");
                  setStepError(null);
                }}
                disabled={product.price_cents < 0}
                className={`customer-service-card ${
                  selectedProductId === product.id ? "is-selected" : ""
                }`}
              >
                <span><Sparkles /></span>
                <div>
                  <p>{product.name}</p>
                  <small>{product.description}</small>
                </div>
                <strong>{money(product.price_cents)}</strong>
                <em>
                  {product.price_cents < 0
                    ? "Invalid price"
                    : product.price_cents === 0
                      ? "Free"
                    : selectedProductId === product.id
                      ? "Selected"
                      : "Select service"}
                </em>
              </motion.button>
            ))}
          </div>
          {visibleProducts.length === 0 && (
            <p className="customer-form-hint" role="status">
              No products or services match that search.
            </p>
          )}
          {visibleProducts.some((product) => product.price_cents === 0) && (
            <p className="customer-form-hint" role="status">
              Free services do not deduct from your wallet balance.
            </p>
          )}
          <button
            type="button"
            className="customer-primary-button"
            disabled={!selectedProduct || selectedProduct.price_cents < 0}
            onClick={() => {
              setStepError(null);
              setOrderStep(2);
            }}
          >
            Continue to requirements <ArrowRight />
          </button>
        </>
      )}

      {orderStep > 1 && (
        <Panel
          title={orderStep === 2 ? "Configure your order" : "Review your order"}
          className="customer-order-form"
        >
          {orderStep === 2 ? (
            <form
              onSubmit={(event) => event.preventDefault()}
              className="customer-order-form-layout"
            >
              <div className="customer-form-grid">
                {serviceType === "website-creation" && (
                  <>
                    <Field label="Website name" value={serviceDetails.websiteName ?? ""} onValueChange={(value) => updateServiceDetail("websiteName", value)} required />
                    <Field label="Website purpose" value={serviceDetails.websitePurpose ?? ""} onValueChange={(value) => updateServiceDetail("websitePurpose", value)} required />
                    <Field label="Reference URL" value={serviceDetails.referenceUrl ?? ""} onValueChange={(value) => updateServiceDetail("referenceUrl", value)} />
                    <Field label="Required features" value={serviceDetails.requirements ?? ""} onValueChange={(value) => updateServiceDetail("requirements", value)} required />
                  </>
                )}
                {serviceType === "exe-application" && (
                  <>
                    <Field label="Application name" value={serviceDetails.applicationName ?? ""} onValueChange={(value) => updateServiceDetail("applicationName", value)} required />
                    <Field label="Application purpose" value={serviceDetails.applicationPurpose ?? ""} onValueChange={(value) => updateServiceDetail("applicationPurpose", value)} required />
                    <Field label="Operating system" value={serviceDetails.operatingSystem ?? ""} onValueChange={(value) => updateServiceDetail("operatingSystem", value)} required />
                    <Field label="Required features" value={serviceDetails.requirements ?? ""} onValueChange={(value) => updateServiceDetail("requirements", value)} required />
                  </>
                )}
                {serviceType === "ppt-making" && (
                  <>
                    <Field label="Presentation topic" value={serviceDetails.topic ?? ""} onValueChange={(value) => updateServiceDetail("topic", value)} required />
                    <Field label="Number of slides" type="number" value={serviceDetails.slideCount ?? ""} onValueChange={(value) => updateServiceDetail("slideCount", value)} required />
                    <Field label="Presentation style" value={serviceDetails.presentationStyle ?? ""} onValueChange={(value) => updateServiceDetail("presentationStyle", value)} required />
                    <Field label="Content and requirements" value={serviceDetails.requirements ?? ""} onValueChange={(value) => updateServiceDetail("requirements", value)} required />
                  </>
                )}
                <Field label="Quantity" type="number" min="1" max="20" value={quantity === "" ? "" : String(quantity)} onValueChange={(value) => setQuantity(value === "" ? "" : Math.max(1, Math.min(20, Number(value))))} required />
              </div>

              <aside className="customer-order-summary">
                <p>Order summary</p>
                <h3>{selectedProduct?.name ?? "Select a service"}</h3>
                <div><span>Unit price</span><strong>{money(selectedProduct?.price_cents ?? 0)}</strong></div>
                <div><span>Quantity</span><strong>{quantity === "" ? "—" : quantity}</strong></div>
                <div className="customer-order-total"><span>Pay from wallet</span><strong>{money(orderTotal)}</strong></div>
                {selectedProduct && selectedProduct.price_cents === 0 && (
                  <small role="status">
                    This is a free service. No wallet funds will be deducted.
                  </small>
                )}
                {data.wallet.balance_cents < orderTotal && (
                  <small>Top up your wallet before placing this order.</small>
                )}
                <div className="customer-order-step-actions">
                  <button type="button" className="customer-secondary-button" onClick={() => setOrderStep(1)}>
                    Back
                  </button>
                  <button type="button" className="customer-primary-button" onClick={reviewOrder}>
                    Review order <ArrowRight />
                  </button>
                </div>
              </aside>
            </form>
          ) : (
            <form onSubmit={submitOrder} className="customer-order-review">
              <div>
                <span>Service</span>
                <strong>{selectedProduct?.name ?? "Select a service"}</strong>
              </div>
              <div>
                <span>Quantity</span>
                <strong>{quantity}</strong>
              </div>
              {Object.entries(serviceDetails)
                .filter(([, value]) => value.trim())
                .map(([key, value]) => (
                  <div key={key}>
                    <span>{key.replace(/([A-Z])/g, " $1")}</span>
                    <strong>{value}</strong>
                  </div>
                ))}
              <div className="customer-order-review-total">
                <span>Pay from wallet</span>
                <strong>{money(orderTotal)}</strong>
              </div>
              <p>
                Wallet balance: {money(data.wallet.balance_cents)}
                {data.wallet.balance_cents < orderTotal && " — top up your wallet before confirming."}
              </p>
              <div className="customer-order-step-actions">
                <button type="button" className="customer-secondary-button" onClick={() => setOrderStep(2)}>
                  Edit details
                </button>
                <button
                  type="submit"
                  disabled={
                    busy ||
                    !selectedProduct ||
                    selectedProduct.price_cents < 0 ||
                    data.wallet.balance_cents < orderTotal
                  }
                  className="customer-primary-button"
                  onClick={triggerHaptic}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <WalletCards className="h-4 w-4" />}
                  Confirm & pay
                </button>
              </div>
            </form>
          )}
          {stepError && (
            <p className="customer-form-error" role="alert" aria-live="assertive">
              {stepError}
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}
