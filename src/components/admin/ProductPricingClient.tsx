"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Copy,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Save,
  X,
} from "lucide-react";
import {
  MAX_PRODUCT_PRICE_CENTS,
  parseRupeesToCents,
} from "@/lib/products/pricing";

interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  price_cents: number;
  is_published: boolean;
}

function isProduct(value: unknown): value is Product {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "slug" in value &&
    typeof value.slug === "string" &&
    "name" in value &&
    typeof value.name === "string" &&
    "description" in value &&
    typeof value.description === "string" &&
    "price_cents" in value &&
    typeof value.price_cents === "number" &&
    Number.isInteger(value.price_cents) &&
    "is_published" in value &&
    typeof value.is_published === "boolean"
  );
}

function slugFromName(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}

function formatPrice(priceCents: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(priceCents / 100);
}

export function ProductPricingClient() {
  const [products, setProducts] = useState<Product[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "PUBLISHED" | "UNPUBLISHED"
  >("ALL");
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [draftNames, setDraftNames] = useState<Record<string, string>>({});
  const [draftSlugs, setDraftSlugs] = useState<Record<string, string>>({});
  const [draftDescriptions, setDraftDescriptions] = useState<
    Record<string, string>
  >({});
  const [draftPublished, setDraftPublished] = useState<Record<string, boolean>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [newDescription, setNewDescription] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [newPublished, setNewPublished] = useState(true);

  const loadProducts = useCallback(async (background = false) => {
    if (background) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const response = await fetch("/api/portals/admin/products");
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error ?? "Unable to load products.");
      }
      if (!Array.isArray(json.products) || !json.products.every(isProduct)) {
        throw new Error("The catalog response has an invalid format.");
      }
      setProducts(json.products);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Network error loading products."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const visibleProducts = products.filter((product) => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const matchesSearch =
      !query ||
      `${product.name} ${product.slug} ${product.description}`
        .toLocaleLowerCase()
        .includes(query);
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "PUBLISHED" && product.is_published) ||
      (statusFilter === "UNPUBLISHED" && !product.is_published);
    return matchesSearch && matchesStatus;
  });

  async function saveProduct(
    event: React.FormEvent<HTMLFormElement>,
    product: Product
  ) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const name = (draftNames[product.id] ?? product.name).trim();
    const description = (
      draftDescriptions[product.id] ?? product.description
    ).trim();
    const isPublished = draftPublished[product.id] ?? product.is_published;
    if (name.length < 2 || name.length > 120) {
      setError("Product names must be between 2 and 120 characters.");
      return;
    }

    const slug = (draftSlugs[product.id] ?? product.slug).trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
      setError("Use a lowercase, hyphen-separated slug for the product.");
      return;
    }

    const priceCents = parseRupeesToCents(
      draftPrices[product.id] ?? String(product.price_cents / 100)
    );
    if (priceCents === null) {
      setError("Enter a valid price of ₹0 or more, with no more than two decimal places.");
      return;
    }
    const nameChanged = name !== product.name;
    const slugChanged = slug !== product.slug;
    const descriptionChanged = description !== product.description;
    const priceChanged = priceCents !== product.price_cents;
    const publishedChanged = isPublished !== product.is_published;
    if (
      !nameChanged &&
      !slugChanged &&
      !descriptionChanged &&
      !priceChanged &&
      !publishedChanged
    ) {
      return;
    }

    setSavingId(product.id);
    try {
      const response = await fetch("/api/portals/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: product.id,
          ...(nameChanged ? { name } : {}),
          ...(slugChanged ? { slug } : {}),
          ...(descriptionChanged ? { description } : {}),
          ...(priceChanged ? { priceCents } : {}),
          ...(publishedChanged ? { isPublished } : {}),
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error ?? "Unable to update product.");
      }
      if (!isProduct(json.product)) {
        throw new Error("The updated product response has an invalid format.");
      }

      setProducts((current) =>
        current.map((item) =>
          item.id === product.id ? json.product : item
        )
      );
      setDraftPrices((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftNames((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftSlugs((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftDescriptions((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftPublished((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      const changes = [
        nameChanged ? "name" : "",
        slugChanged ? "slug" : "",
        descriptionChanged ? "description" : "",
        priceChanged ? "price" : "",
        publishedChanged ? "publication status" : "",
      ].filter(Boolean);
      setNotice(`${changes.join(" and ")} updated for ${json.product.name}.`);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Network error updating product."
      );
    } finally {
      setSavingId(null);
    }
  }

  async function createProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);

    const name = newName.trim();
    const slug = newSlug.trim().toLowerCase();
    const priceCents = parseRupeesToCents(newPrice);
    if (name.length < 2 || name.length > 120) {
      setError("Product names must be between 2 and 120 characters.");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
      setError("Use a lowercase, hyphen-separated slug for the product.");
      return;
    }
    if (priceCents === null) {
      setError("Enter a valid price of ₹0 or more, with no more than two decimal places.");
      return;
    }

    setCreating(true);
    try {
      const response = await fetch("/api/portals/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          slug,
          description: newDescription.trim(),
          priceCents,
          isPublished: newPublished,
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error ?? "Unable to create product.");
      }
      if (!isProduct(json.product)) {
        throw new Error("The new product response has an invalid format.");
      }

      setProducts((current) => [json.product, ...current]);
      setNotice(`${json.product.name} was added to the catalog.`);
      setNewName("");
      setNewSlug("");
      setSlugEdited(false);
      setNewDescription("");
      setNewPrice("");
      setNewPublished(true);
      setCreateFormOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Network error creating product."
      );
    } finally {
      setCreating(false);
    }
  }

  async function deleteProduct(product: Product) {
    setError(null);
    setNotice(null);
    setDeletingId(product.id);

    try {
      const response = await fetch("/api/portals/admin/products", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: product.id }),
      });
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json.error ?? "Unable to delete product.");
      }

      setProducts((current) =>
        current.filter((item) => item.id !== product.id)
      );
      setDraftNames((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftSlugs((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftPrices((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftDescriptions((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setDraftPublished((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setConfirmDeleteId(null);
      setNotice(`${product.name} was deleted from the catalog.`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Network error deleting product."
      );
    } finally {
      setDeletingId(null);
    }
  }

  function prepareDuplicate(product: Product) {
    const baseSlug = slugFromName(product.slug).slice(0, 60) || "product";
    let copySlug = `${baseSlug}-copy`;
    let suffix = 2;
    while (products.some((item) => item.slug === copySlug)) {
      copySlug = `${baseSlug}-copy-${suffix}`;
      suffix += 1;
    }

    setNewName(`${product.name.slice(0, 114)} copy`);
    setNewSlug(copySlug);
    setSlugEdited(true);
    setNewDescription(product.description);
    setNewPrice(String(product.price_cents / 100));
    setNewPublished(false);
    setCreateFormOpen(true);
    setError(null);
    setNotice(
      `${product.name} has been copied into the form as an unpublished draft.`
    );
  }

  return (
    <div className="admin-product-pricing">
      <header className="admin-product-header">
        <div>
          <p className="admin-product-eyebrow">CATALOG · SUPER ADMIN</p>
          <h1>Products &amp; pricing</h1>
          <p>Edit catalog names and prices, or add a new product.</p>
        </div>
        <Link href="/admin" className="admin-product-back">
          <ArrowLeft className="h-4 w-4" />
          Admin overview
        </Link>
      </header>

      <div className="admin-product-pricing-note" role="note">
        <strong>Catalog edits apply to future orders.</strong>
        <span>
          Existing order records remain unchanged. Products with order history
          cannot be deleted.
        </span>
      </div>

      {error && (
        <div className="admin-product-alert admin-product-alert-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="admin-product-alert admin-product-alert-success" role="status">
          {notice}
        </div>
      )}

      <section className="admin-product-section" aria-labelledby="product-list-title">
        <div className="admin-product-section-heading">
          <div>
            <p className="admin-product-eyebrow">CATALOG MANAGEMENT</p>
            <h2 id="product-list-title">Products</h2>
          </div>
          <div className="admin-product-section-actions">
            {!loading && <span>{visibleProducts.length} of {products.length} products</span>}
            <button
              type="button"
              onClick={() => setCreateFormOpen((open) => !open)}
              aria-expanded={createFormOpen}
              aria-controls="admin-product-create-form"
              disabled={
                creating || savingId !== null || deletingId !== null
              }
              className="admin-product-add-toggle"
            >
              {createFormOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              {createFormOpen ? "Close form" : "Add product"}
            </button>
            <button
              type="button"
              onClick={() => loadProducts(true)}
              disabled={
                refreshing ||
                savingId !== null ||
                deletingId !== null ||
                creating
              }
              aria-busy={refreshing}
              className="admin-product-refresh"
            >
              {refreshing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <label className="admin-product-field" htmlFor="admin-product-search">
            <span>Search products</span>
            <span className="relative block">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
              />
              <input
                id="admin-product-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search name, slug, or description"
                className="admin-product-text-input pl-10"
              />
            </span>
          </label>
          <label className="admin-product-field" htmlFor="admin-product-status-filter">
            <span>Publication status</span>
            <select
              id="admin-product-status-filter"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(
                  event.target.value === "PUBLISHED" ||
                    event.target.value === "UNPUBLISHED"
                    ? event.target.value
                    : "ALL"
                )
              }
              className="admin-product-text-input"
            >
              <option value="ALL">All products</option>
              <option value="PUBLISHED">Published</option>
              <option value="UNPUBLISHED">Unpublished</option>
            </select>
          </label>
        </div>

        {createFormOpen && (
          <form
            id="admin-product-create-form"
            className="admin-product-create-form"
            onSubmit={createProduct}
          >
            <div className="admin-product-create-heading">
              <div>
                <p className="admin-product-eyebrow">NEW CATALOG ITEM</p>
                <h3>Add a product</h3>
              </div>
              <p>Published items appear in the customer catalog.</p>
            </div>
            <div className="admin-product-create-grid">
              <div className="admin-product-field">
                <label htmlFor="admin-product-new-name">Product name</label>
                <input
                  id="admin-product-new-name"
                  type="text"
                  autoComplete="off"
                  minLength={2}
                  maxLength={120}
                  required
                  value={newName}
                  onChange={(event) => {
                    const value = event.target.value;
                    setNewName(value);
                    if (!slugEdited) setNewSlug(slugFromName(value));
                  }}
                  className="admin-product-text-input"
                />
              </div>
              <div className="admin-product-field">
                <label htmlFor="admin-product-new-slug">Product slug</label>
                <input
                  id="admin-product-new-slug"
                  type="text"
                  autoComplete="off"
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  minLength={2}
                  maxLength={80}
                  required
                  value={newSlug}
                  onChange={(event) => {
                    setSlugEdited(true);
                    setNewSlug(event.target.value.toLowerCase());
                  }}
                  className="admin-product-text-input"
                />
                <small>Lowercase letters, numbers, and hyphens.</small>
              </div>
              <div className="admin-product-field">
                <label htmlFor="admin-product-new-price">Price (INR)</label>
                <div className="admin-product-price-input-wrap">
                  <span aria-hidden="true">₹</span>
                  <input
                    id="admin-product-new-price"
                    type="number"
                    min="0"
                    max={String(MAX_PRODUCT_PRICE_CENTS / 100)}
                    step="0.01"
                    inputMode="decimal"
                    required
                    value={newPrice}
                    onChange={(event) => setNewPrice(event.target.value)}
                    className="admin-product-new-price-input"
                  />
                </div>
                <small>Enter ₹0 for a free service.</small>
              </div>
              <div className="admin-product-field admin-product-description-field">
                <label htmlFor="admin-product-new-description">Description</label>
                <textarea
                  id="admin-product-new-description"
                  maxLength={1000}
                  rows={3}
                  value={newDescription}
                  onChange={(event) => setNewDescription(event.target.value)}
                  className="admin-product-text-input admin-product-textarea"
                />
              </div>
            </div>
            <div className="admin-product-create-footer">
              <label className="admin-product-publish-toggle">
                <input
                  type="checkbox"
                  checked={newPublished}
                  onChange={(event) => setNewPublished(event.target.checked)}
                />
                Publish in customer catalog
              </label>
              <button
                type="submit"
                disabled={
                  creating ||
                  savingId !== null ||
                  deletingId !== null ||
                  parseRupeesToCents(newPrice) === null
                }
                aria-busy={creating}
                className="admin-product-save"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {creating ? "Adding product..." : "Add product"}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="admin-product-loading" role="status">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading catalog...
          </div>
        ) : products.length === 0 && !error ? (
          <p className="admin-product-empty">No products are in the catalog.</p>
        ) : visibleProducts.length === 0 ? (
          <p className="admin-product-empty">
            No products match the current search and publication filters.
          </p>
        ) : (
          <div className="admin-product-grid">
            {visibleProducts.map((product) => {
              const draftName = draftNames[product.id] ?? product.name;
              const nameChanged = draftName.trim() !== product.name;
              const draftSlug = draftSlugs[product.id] ?? product.slug;
              const slugChanged =
                draftSlug.trim().toLowerCase() !== product.slug;
              const draftPrice =
                draftPrices[product.id] ?? String(product.price_cents / 100);
              const draftCents = parseRupeesToCents(draftPrice);
              const priceChanged =
                draftCents !== null && draftCents !== product.price_cents;
              const draftDescription =
                draftDescriptions[product.id] ?? product.description;
              const descriptionChanged =
                draftDescription.trim() !== product.description;
              const draftPublishedValue =
                draftPublished[product.id] ?? product.is_published;
              const publishedChanged =
                draftPublishedValue !== product.is_published;
              const nameIsValid =
                draftName.trim().length >= 2 && draftName.trim().length <= 120;

              return (
                <article className="admin-product-card" key={product.id}>
                  <div className="admin-product-card-top">
                    <div className="admin-product-mark" aria-hidden="true">
                      {product.name.slice(0, 1).toUpperCase()}
                    </div>
                    <span
                      className="admin-product-published"
                      data-published={product.is_published}
                    >
                      {product.is_published ? "Published" : "Unpublished"}
                    </span>
                    <button
                      type="button"
                      onClick={() => prepareDuplicate(product)}
                      disabled={
                        creating || savingId !== null || deletingId !== null
                      }
                      className="admin-product-refresh"
                      aria-label={`Duplicate ${product.name} as an unpublished draft`}
                    >
                      <Copy className="h-4 w-4" />
                      Duplicate
                    </button>
                  </div>

                  <div className="admin-product-card-copy">
                    <h3>{product.name}</h3>
                    <p>{product.description || "No description provided."}</p>
                  </div>

                  <div className="admin-product-current-price">
                    <span>Current price</span>
                    <strong>{formatPrice(product.price_cents)}</strong>
                  </div>

                  <form
                    className="admin-product-edit-form"
                    onSubmit={(event) => saveProduct(event, product)}
                  >
                    <div className="admin-product-field">
                      <label htmlFor={`product-name-${product.id}`}>
                        Product name
                      </label>
                      <input
                        id={`product-name-${product.id}`}
                        type="text"
                        minLength={2}
                        maxLength={120}
                        required
                        value={draftName}
                        onChange={(event) =>
                          setDraftNames((current) => ({
                            ...current,
                            [product.id]: event.target.value,
                          }))
                        }
                        className="admin-product-text-input"
                      />
                    </div>
                    <div className="admin-product-field">
                      <label htmlFor={`product-slug-${product.id}`}>
                        Product slug
                      </label>
                      <input
                        id={`product-slug-${product.id}`}
                        type="text"
                        pattern="[a-z0-9]+(-[a-z0-9]+)*"
                        minLength={2}
                        maxLength={80}
                        required
                        value={draftSlug}
                        onChange={(event) =>
                          setDraftSlugs((current) => ({
                            ...current,
                            [product.id]: event.target.value.toLowerCase(),
                          }))
                        }
                        className="admin-product-text-input"
                      />
                      <small>Changing the slug affects future catalog selections.</small>
                    </div>
                    <div className="admin-product-field admin-product-description-field">
                      <label htmlFor={`product-description-${product.id}`}>
                        Description
                      </label>
                      <textarea
                        id={`product-description-${product.id}`}
                        maxLength={1000}
                        rows={3}
                        value={draftDescription}
                        onChange={(event) =>
                          setDraftDescriptions((current) => ({
                            ...current,
                            [product.id]: event.target.value,
                          }))
                        }
                        className="admin-product-text-input admin-product-textarea"
                      />
                    </div>
                    <label className="admin-product-publish-toggle">
                      <input
                        type="checkbox"
                        checked={draftPublishedValue}
                        onChange={(event) =>
                          setDraftPublished((current) => ({
                            ...current,
                            [product.id]: event.target.checked,
                          }))
                        }
                      />
                      Published in customer catalog
                    </label>
                    <div className="admin-product-field">
                      <label htmlFor={`product-price-${product.id}`}>
                        New price <span>(INR)</span>
                      </label>
                      <div className="admin-product-price-controls">
                        <div className="admin-product-price-input-wrap">
                          <span aria-hidden="true">₹</span>
                          <input
                            id={`product-price-${product.id}`}
                            type="number"
                            min="0"
                            max={String(MAX_PRODUCT_PRICE_CENTS / 100)}
                            step="0.01"
                            inputMode="decimal"
                            required
                            value={draftPrice}
                            onChange={(event) =>
                              setDraftPrices((current) => ({
                                ...current,
                                [product.id]: event.target.value,
                              }))
                            }
                            aria-label={`New price in Indian rupees for ${product.name}`}
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={
                            savingId !== null ||
                            deletingId !== null ||
                            creating ||
                            !nameIsValid ||
                            draftCents === null ||
                            (!nameChanged &&
                              !slugChanged &&
                              !descriptionChanged &&
                              !priceChanged &&
                              !publishedChanged)
                          }
                          aria-busy={savingId === product.id}
                          className="admin-product-save"
                        >
                          {savingId === product.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Save className="h-4 w-4" />
                          )}
                          {savingId === product.id ? "Saving" : "Save changes"}
                        </button>
                      </div>
                    </div>
                    <small>Changes are recorded in the security audit log.</small>
                  </form>

                  {confirmDeleteId === product.id ? (
                    <div
                      className="admin-product-delete-confirm"
                      role="group"
                      aria-label={`Confirm deletion of ${product.name}`}
                    >
                      <p>
                        Delete <strong>{product.name}</strong>? This can’t be
                        undone. Products with order history are protected.
                      </p>
                      <div>
                        <button
                          type="button"
                          disabled={deletingId !== null}
                          onClick={() => setConfirmDeleteId(null)}
                          className="admin-product-delete-cancel"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deletingId !== null}
                          aria-busy={deletingId === product.id}
                          onClick={() => deleteProduct(product)}
                          className="admin-product-delete-confirm-button"
                        >
                          {deletingId === product.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : null}
                          {deletingId === product.id
                            ? "Deleting..."
                            : "Delete product"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={
                        savingId !== null ||
                        deletingId !== null ||
                        creating
                      }
                      onClick={() => setConfirmDeleteId(product.id)}
                      className="admin-product-delete-start"
                    >
                      Delete product
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
