import { apiErrorResponse } from "@/lib/api/error-response";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MAX_PRODUCT_PRICE_CENTS } from "@/lib/products/pricing";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "products:manage",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { data, error } = await adminClient
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return apiErrorResponse(error, "api/portals/admin/products", 400);
  }
  return NextResponse.json({ products: data ?? [] });
}

const productSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase, hyphen-separated product slug."),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).default(""),
  priceCents: z.number().int().min(0).max(MAX_PRODUCT_PRICE_CENTS),
  isPublished: z.boolean().default(true),
}).strict();

const productUpdateSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(2).max(120).optional(),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        "Use a lowercase, hyphen-separated product slug."
      )
      .optional(),
    description: z.string().trim().max(1000).optional(),
    priceCents: z.number().int().min(0).max(MAX_PRODUCT_PRICE_CENTS).optional(),
    isPublished: z.boolean().optional(),
  })
  .strict()
  .refine(
    (product) =>
      product.name !== undefined ||
      product.slug !== undefined ||
      product.description !== undefined ||
      product.priceCents !== undefined ||
      product.isPublished !== undefined,
    "Update a product name, slug, description, price, or publication status."
  );

export async function PATCH(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "products:manage",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = productUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product update." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { data: current, error: currentError } = await adminClient
    .from("products")
    .select("*")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (currentError) {
    return apiErrorResponse(currentError, "api/portals/admin/products", 400);
  }
  if (!current) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const nextName = parsed.data.name ?? current.name;
  const nextSlug = parsed.data.slug ?? current.slug;
  const nextDescription = parsed.data.description ?? current.description;
  const nextPrice = parsed.data.priceCents ?? current.price_cents;
  const nextPublished = parsed.data.isPublished ?? current.is_published;
  if (
    nextName === current.name &&
    nextSlug === current.slug &&
    nextDescription === current.description &&
    nextPrice === current.price_cents &&
    nextPublished === current.is_published
  ) {
    return NextResponse.json({ product: current });
  }

  const { data: product, error } = await adminClient
    .from("products")
    .update({
      updated_by: decision.context.userId,
      name: nextName,
      slug: nextSlug,
      description: nextDescription,
      price_cents: nextPrice,
      is_published: nextPublished,
    })
    .eq("id", parsed.data.id)
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "A product with this slug already exists." },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/portals/admin/products", 400);
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const nameChanged = nextName !== current.name;
  const slugChanged = nextSlug !== current.slug;
  const descriptionChanged = nextDescription !== current.description;
  const priceChanged = nextPrice !== current.price_cents;
  const publishedChanged = nextPublished !== current.is_published;
  const changedFields = [
    nameChanged,
    slugChanged,
    descriptionChanged,
    priceChanged,
    publishedChanged,
  ].filter(Boolean).length;
  const action =
    changedFields > 1
      ? "PRODUCT_UPDATED"
      : publishedChanged
        ? "PRODUCT_PUBLISH_STATUS_UPDATED"
        : descriptionChanged
          ? "PRODUCT_DESCRIPTION_UPDATED"
          : slugChanged
            ? "PRODUCT_SLUG_UPDATED"
            : nameChanged
              ? "PRODUCT_RENAMED"
              : "PRODUCT_PRICE_UPDATED";
  await recordAuditLog(adminClient, {
    actorId: decision.context.userId,
    action,
    targetResource: `products:${product.id}`,
    previousValue: {
      name: current.name,
      slug: current.slug,
      description: current.description,
      price_cents: current.price_cents,
      is_published: current.is_published,
    },
    newValue: {
      name: product.name,
      slug: product.slug,
      description: product.description,
      price_cents: product.price_cents,
      is_published: product.is_published,
    },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({ product });
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "products:manage",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = productSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product payload." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { data, error } = await adminClient
    .from("products")
    .insert({
      slug: parsed.data.slug,
      name: parsed.data.name,
      description: parsed.data.description,
      price_cents: parsed.data.priceCents,
      is_published: parsed.data.isPublished,
      updated_by: decision.context.userId,
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "A product with this slug already exists." },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/portals/admin/products", 400);
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  await recordAuditLog(adminClient, {
    actorId: decision.context.userId,
    action: "PRODUCT_CREATED",
    targetResource: `products:${data.id}`,
    newValue: { name: data.name, slug: data.slug, price_cents: data.price_cents },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({ product: data }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "SUPER_ADMIN",
    requiredPermission: "products:manage",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = z.object({ id: z.string().uuid() }).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product ID." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { data: product, error: productError } = await adminClient
    .from("products")
    .select("id, name, slug, price_cents")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (productError) {
    return apiErrorResponse(productError, "api/portals/admin/products", 400);
  }
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const { data: linkedOrder, error: linkedOrderError } = await adminClient
    .from("orders")
    .select("id")
    .eq("product_id", parsed.data.id)
    .limit(1)
    .maybeSingle();

  if (linkedOrderError) {
    return apiErrorResponse(linkedOrderError, "api/portals/admin/products", 400);
  }
  if (linkedOrder) {
    return NextResponse.json(
      { error: "This product has order history and cannot be deleted. Unpublish it instead." },
      { status: 409 }
    );
  }

  const { data, error } = await adminClient
    .from("products")
    .delete()
    .eq("id", parsed.data.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23503") {
      return NextResponse.json(
        {
          error:
            "This product has order history and cannot be deleted. Unpublish it instead.",
        },
        { status: 409 }
      );
    }
    return apiErrorResponse(error, "api/portals/admin/products", 400);
  }
  if (!data) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  await recordAuditLog(adminClient, {
    actorId: decision.context.userId,
    action: "PRODUCT_DELETED",
    targetResource: `products:${data.id}`,
    previousValue: {
      name: product.name,
      slug: product.slug,
      price_cents: product.price_cents,
    },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({ deleted: true });
}
