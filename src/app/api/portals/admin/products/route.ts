import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import { requireApiAuth } from "@/lib/auth/guards";
import { getClientMetadata, isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  const decision = await requireApiAuth({
    portal: "ADMIN",
    requiredPermission: "products:manage",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  return NextResponse.json({ products: data ?? [] });
}

const productSchema = z.object({
  slug: z.string().min(2).max(80),
  name: z.string().min(2).max(120),
  description: z.string().max(1000).default(""),
  priceCents: z.number().int().min(0),
  isPublished: z.boolean().default(true),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "ADMIN",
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

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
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
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const { ipAddress, userAgent } = getClientMetadata(request.headers);
  const adminClient = createSupabaseAdminClient();
  await recordAuditLog(adminClient, {
    actorId: decision.context.userId,
    action: "PRODUCT_CREATED",
    targetResource: `products:${data.id}`,
    newValue: { name: data.name, price_cents: data.price_cents },
    ipAddress,
    userAgent,
  });

  return NextResponse.json({ product: data }, { status: 201 });
}
