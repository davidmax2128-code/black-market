import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MAX_REQUIREMENT_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPTED_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "application/zip",
]);

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:orders",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const { orderId } = await context.params;
  const parsedOrderId = z.string().uuid().safeParse(orderId);
  if (!parsedOrderId.success) {
    return NextResponse.json({ error: "Invalid order ID." }, { status: 400 });
  }

  const adminClient = createSupabaseAdminClient();
  const { data: order, error: orderError } = await adminClient
    .from("orders")
    .select("id, customer_id, status")
    .eq("id", parsedOrderId.data)
    .eq("customer_id", decision.context.userId)
    .maybeSingle();
  if (orderError) {
    return NextResponse.json({ error: "Could not verify the order." }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  if (!["PENDING", "PAID"].includes(String(order.status).toUpperCase())) {
    return NextResponse.json(
      { error: "Requirement files can only be added while the order is pending or paid." },
      { status: 409 }
    );
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a file to upload." }, { status: 400 });
  }
  if (!ACCEPTED_TYPES.has(file.type)) {
    return NextResponse.json({ error: "This file type is not supported." }, { status: 415 });
  }
  if (file.size <= 0) {
    return NextResponse.json({ error: "The selected file is empty." }, { status: 400 });
  }
  if (file.size > MAX_REQUIREMENT_FILE_BYTES) {
    return NextResponse.json({ error: "Requirement files must be 10 MB or smaller." }, { status: 413 });
  }

  const { count, error: countError } = await adminClient
    .from("order_files")
    .select("id", { count: "exact", head: true })
    .eq("order_id", parsedOrderId.data)
    .eq("kind", "REQUIREMENT");
  if (countError) {
    return NextResponse.json({ error: "Could not verify existing requirement files." }, { status: 500 });
  }
  if ((count ?? 0) >= 5) {
    return NextResponse.json(
      { error: "This order already has the maximum of 5 requirement files." },
      { status: 409 }
    );
  }

  const safeName = file.name
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120) || "requirement";
  const storageName = `requirements/${decision.context.userId}/${parsedOrderId.data}/${crypto.randomUUID()}-${safeName}`;
  const bytes = await file.arrayBuffer();
  const { error: uploadError } = await adminClient.storage
    .from("nexora-private-files")
    .upload(storageName, bytes, {
      contentType: file.type,
      upsert: false,
    });
  if (uploadError) {
    return NextResponse.json({ error: "The requirement file could not be uploaded." }, { status: 500 });
  }

  const { error: recordError } = await adminClient
    .from("order_files")
    .insert({
      order_id: parsedOrderId.data,
      uploaded_by: decision.context.userId,
      file_name: safeName,
      file_path: storageName,
      kind: "REQUIREMENT",
    });
  if (recordError) {
    await adminClient.storage
      .from("nexora-private-files")
      .remove([storageName]);
    return NextResponse.json({ error: "The upload was saved but could not be attached." }, { status: 500 });
  }

  return NextResponse.json(
    { ok: true, fileName: safeName },
    { status: 201 }
  );
}
