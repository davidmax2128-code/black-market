"use client";

import React, { useState } from "react";
import Image from "next/image";
import { motion } from "framer-motion";
import { ArrowRight, CreditCard, Loader2, Search, Sparkles, Upload } from "lucide-react";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";
import {
  EXPRESS_ORDER_FEE_CENTS,
  getMissingOrderRequirements,
  money,
} from "../workspace-model";
import type { Product, WorkspaceData } from "../workspace-model";
import { Field, Panel } from "../shared";
import { PaymentReceipt, type ManualPaymentReceipt } from "../PaymentReceipt";

export function NewOrder({
  data,
  busy,
  paymentOrder,
  submitPayment,
  onViewOrders,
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
  requirementFiles,
  setRequirementFiles,
  requirementUploadProgress,
}: {
  data: WorkspaceData;
  busy: boolean;
  paymentOrder: { id: string; amountCents: number; serviceName: string } | null;
  submitPayment: (
    utrReference: string,
    evidence: File | null
  ) => Promise<ManualPaymentReceipt>;
  onViewOrders: () => void;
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
  requirementFiles: File[];
  setRequirementFiles: (files: File[]) => void;
  requirementUploadProgress: number;
}) {
  const [productSearch, setProductSearch] = useState("");
  const [orderStep, setOrderStep] = useState(1);
  const [stepError, setStepError] = useState<string | null>(null);
  const [utrReference, setUtrReference] = useState("");
  const [paymentEvidence, setPaymentEvidence] = useState<File | null>(null);
  const [paymentReceipt, setPaymentReceipt] = useState<ManualPaymentReceipt | null>(null);
  const [paymentSubmitError, setPaymentSubmitError] = useState<string | null>(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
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
        {["Choose service", "Requirements", paymentOrder ? "Direct payment" : "Review"].map((label, index) => (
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

      {paymentOrder ? (
        <Panel title="Complete direct payment" className="customer-order-form">
          <div className="grid gap-5 md:grid-cols-[1fr_auto] md:items-center">
            <div className="space-y-3">
              <p className="text-sm text-zinc-300">{paymentOrder.serviceName}</p>
              <p className="text-2xl font-bold text-white">{money(paymentOrder.amountCents)}</p>
              <p className="text-sm text-zinc-400">
                Order {paymentOrder.id.slice(0, 8).toUpperCase()} ·{" "}
                {paymentOrder.amountCents > 0
                  ? "Scan the QR, enter this exact amount in your UPI app, then submit the UPI reference for Finance verification."
                  : "This free order does not require payment."}
              </p>
              {paymentReceipt ? (
                <PaymentReceipt
                  receipt={paymentReceipt}
                  serviceName={paymentOrder.serviceName}
                />
              ) : (
                <>
                  {paymentOrder.amountCents > 0 && (
                    <form
                      className="space-y-4"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        setPaymentSubmitting(true);
                        setPaymentSubmitError(null);
                        try {
                          const receipt = await submitPayment(utrReference, paymentEvidence);
                          setPaymentReceipt(receipt);
                        } catch (error) {
                          setPaymentSubmitError(
                            error instanceof Error ? error.message : "Payment details could not be submitted."
                          );
                        } finally {
                          setPaymentSubmitting(false);
                        }
                      }}
                    >
                      <label className="customer-field">
                        <span>UPI transaction reference / UTR</span>
                        <input
                          required
                          minLength={6}
                          maxLength={100}
                          value={utrReference}
                          onChange={(event) => setUtrReference(event.target.value)}
                          placeholder="Enter the reference shown by your UPI app"
                        />
                      </label>
                      <label className="customer-field">
                        <span>Payment screenshot (optional)</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(event) => setPaymentEvidence(event.target.files?.[0] ?? null)}
                        />
                        <small>Private to Finance · JPEG, PNG, or WebP · up to 5 MB</small>
                      </label>
                      {paymentEvidence && (
                        <p className="customer-form-hint" role="status">
                          <Upload className="mr-1 inline h-4 w-4" />
                          {paymentEvidence.name}
                        </p>
                      )}
                      {paymentSubmitError && (
                        <p className="customer-form-error" role="alert">{paymentSubmitError}</p>
                      )}
                      <button
                        type="submit"
                        disabled={paymentSubmitting || !utrReference.trim()}
                        className="customer-primary-button"
                      >
                        {paymentSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                        I have paid — submit for verification
                      </button>
                    </form>
                  )}
                </>
              )}
              <button type="button" className="customer-secondary-button" onClick={onViewOrders}>
                View order status
              </button>
            </div>
            {paymentOrder.amountCents > 0 && !paymentReceipt && (
              <div className="space-y-2 text-center">
              <Image
                src="/payment-qr.png"
                alt="UPI payment QR code for tpauluffy@fam"
                width={300}
                height={300}
                unoptimized
                className="mx-auto rounded-xl bg-white p-2"
              />
                <p className="text-xs text-zinc-400">UPI ID: tpauluffy@fam</p>
                <p className="text-xs text-zinc-500">Enter {money(paymentOrder.amountCents)} and order {paymentOrder.id.slice(0, 8).toUpperCase()} in your UPI app.</p>
              </div>
            )}
          </div>
        </Panel>
      ) : (
      <>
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
                <strong>{product.slug === "exe-application" && product.price_cents === 0 ? "Get a quote" : money(product.price_cents)}</strong>
                <em>
                  {product.price_cents < 0
                    ? "Invalid price"
                    : product.slug === "exe-application" && product.price_cents === 0
                      ? "Get quote"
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
                <label className="customer-field">
                  <span>Delivery preference</span>
                  <select
                    value={serviceDetails.deliveryPreference ?? "STANDARD"}
                    onChange={(event) => updateServiceDetail("deliveryPreference", event.target.value)}
                    required
                  >
                    <option value="STANDARD">Standard</option>
                    <option value="EXPRESS">Express — +₹70 per product, urgent priority</option>
                  </select>
                </label>
                <label className="customer-field">
                  <span>Requirement files</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.jpg,.jpeg,.png,.webp,.txt,.zip"
                    onChange={(event) =>
                      setRequirementFiles(Array.from(event.target.files ?? []).slice(0, 5))
                    }
                  />
                  <small>Up to 5 files, 10 MB each. Uploaded after the order is created.</small>
                </label>
                {requirementFiles.length > 0 && (
                  <p className="customer-form-hint" role="status">
                    {requirementFiles.map((file) => file.name).join(", ")}
                  </p>
                )}
                {requirementUploadProgress > 0 && requirementUploadProgress < 100 && (
                  <progress
                    className="h-2 w-full"
                    max={100}
                    value={requirementUploadProgress}
                    aria-label="Requirement file upload progress"
                  />
                )}
              </div>

              <aside className="customer-order-summary">
                <p>Order summary</p>
                <h3>{selectedProduct?.name ?? "Select a service"}</h3>
                <div><span>Unit price</span><strong>{selectedProduct?.slug === "exe-application" && selectedProduct.price_cents === 0 ? "Get a quote" : money(selectedProduct?.price_cents ?? 0)}</strong></div>
                <div><span>Quantity</span><strong>{quantity === "" ? "—" : quantity}</strong></div>
                {serviceDetails.deliveryPreference === "EXPRESS" && (
                  <div>
                    <span>Express priority fee ({Number(quantity || 1)} × ₹70)</span>
                    <strong>{money(EXPRESS_ORDER_FEE_CENTS * Number(quantity || 1))}</strong>
                  </div>
                )}
                <div className="customer-order-total">
                  <span>Direct payment</span>
                  <strong>
                    {selectedProduct?.slug === "exe-application" &&
                    selectedProduct.price_cents === 0 &&
                    serviceDetails.deliveryPreference !== "EXPRESS"
                      ? "Quote required"
                      : money(orderTotal)}
                  </strong>
                </div>
                {selectedProduct && selectedProduct.slug === "exe-application" && selectedProduct.price_cents === 0 && (
                  <small role="status">
                    Base product pricing is confirmed with the studio before payment.
                  </small>
                )}
                {selectedProduct &&
                  selectedProduct.slug !== "exe-application" &&
                  selectedProduct.price_cents === 0 &&
                  (serviceDetails.deliveryPreference === "EXPRESS" ? (
                    <small role="status">
                      This service has no base charge; the Express fee is still payable.
                    </small>
                  ) : (
                    <small role="status">This is a free service. No payment is required.</small>
                  ))}
                {selectedProduct &&
                  (selectedProduct.price_cents > 0 ||
                    serviceDetails.deliveryPreference === "EXPRESS") && (
                  <small>Payment is collected directly through UPI after the order is created.</small>
                )}
                {selectedProduct &&
                  (selectedProduct.price_cents > 0 ||
                    serviceDetails.deliveryPreference === "EXPRESS") && (
                  <figure className="mx-auto mt-4 flex w-full max-w-[220px] flex-col items-center gap-2 rounded-xl border border-white/10 bg-white p-3 text-center">
                    <Image
                      src="/payment-qr.png"
                      alt="UPI payment QR code for tpauluffy@fam"
                      width={200}
                      height={200}
                      unoptimized
                      className="h-auto w-full rounded-lg"
                    />
                    <figcaption className="space-y-1">
                      <span className="block text-xs font-semibold text-zinc-300">
                        UPI ID: tpauluffy@fam
                      </span>
                      <span className="block text-xs text-zinc-500">
                        Place the order first, then pay {money(orderTotal)} on the next screen.
                      </span>
                    </figcaption>
                  </figure>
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
              {requirementFiles.length > 0 && (
                <div>
                  <span>Requirement files</span>
                  <strong>{requirementFiles.map((file) => file.name).join(", ")}</strong>
                </div>
              )}
              <div className="customer-order-review-total">
                <span>Direct payment</span>
                <strong>{money(orderTotal)}</strong>
              </div>
              <p>Complete payment directly through UPI. Your order will remain pending until payment is confirmed.</p>
              <div className="customer-order-step-actions">
                <button type="button" className="customer-secondary-button" onClick={() => setOrderStep(2)}>
                  Edit details
                </button>
                <button
                  type="submit"
                  disabled={
                    busy ||
                    !selectedProduct ||
                      selectedProduct.price_cents < 0
                  }
                  className="customer-primary-button"
                  onClick={triggerHaptic}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                  Confirm & pay directly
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
      </>
      )}
    </div>
  );
}
