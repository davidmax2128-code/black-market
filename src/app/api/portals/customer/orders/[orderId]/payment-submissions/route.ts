import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAuth } from "@/lib/auth/guards";
import { isAllowedOrigin } from "@/lib/auth/security-utils";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const MAX_EVIDENCE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_EVIDENCE_TYPES = new Map([
  ["image/jpeg", { extension: "jpg", signature: [0xff, 0xd8, 0xff] }],
  ["image/png", { extension: "png", signature: [0x89, 0x50, 0x4e, 0x47] }],
  ["image/webp", { extension: "webp", signature: [0x52, 0x49, 0x46, 0x46] }],
]);

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin request rejected." }, { status: 403 });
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

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Submit the payment reference and optional screenshot." }, { status: 400 });
  }

  const parsedReference = z
    .string()
    .trim()
    .min(6)
    .max(100)
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ._/-]*$/)
    .safeParse(form.get("utrReference"));
  if (!parsedReference.success) {
    return NextResponse.json(
      { error: "Enter a valid UPI transaction reference (6–100 letters or numbers)." },
      { status: 400 }
    );
  }

  const evidence = form.get("evidence");
  if (evidence !== null && !(evidence instanceof File)) {
    return NextResponse.json({ error: "The payment screenshot is invalid." }, { status: 400 });
  }
  if (evidence instanceof File && !ACCEPTED_EVIDENCE_TYPES.has(evidence.type)) {
    return NextResponse.json(
      { error: "Payment evidence must be a JPEG, PNG, or WebP image." },
      { status: 415 }
    );
  }
  if (evidence instanceof File && (evidence.size <= 0 || evidence.size > MAX_EVIDENCE_BYTES)) {
    return NextResponse.json(
      { error: "The payment screenshot must be larger than 0 bytes and no larger than 5 MB." },
      { status: 413 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const customerId = decision.context.userId;
  const { data: order, error: orderError } = await adminClient
    .from("orders")
    .select("id, customer_id, amount_cents, status")
    .eq("id", parsedOrderId.data)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (orderError) {
    return NextResponse.json({ error: "Could not check the order payment status." }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }
  if (order.status !== "PENDING" || order.amount_cents <= 0) {
    return NextResponse.json(
      { error: "This order is not awaiting direct payment." },
      { status: 409 }
    );
  }

  let evidencePath: string | null = null;
  if (evidence instanceof File) {
    const fileType = ACCEPTED_EVIDENCE_TYPES.get(evidence.type);
    if (!fileType) {
      return NextResponse.json({ error: "The payment screenshot type is not supported." }, { status: 415 });
    }
    const bytes = new Uint8Array(await evidence.arrayBuffer());
    const hasSignature = fileType.signature.every((byte, index) => bytes[index] === byte);
    if (!hasSignature || (evidence.type === "image/webp" && String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP")) {
      return NextResponse.json({ error: "The uploaded file is not a valid image of the selected type." }, { status: 415 });
    }

    evidencePath = `payment-evidence/${customerId}/${order.id}/${randomUUID()}.${fileType.extension}`;
    const { error: uploadError } = await adminClient.storage
      .from("nexora-private-files")
      .upload(evidencePath, bytes, { contentType: evidence.type, upsert: false });
    if (uploadError) {
      return NextResponse.json({ error: "The payment screenshot could not be uploaded." }, { status: 500 });
    }
  }

  const { data, error } = await adminClient.rpc("submit_manual_order_payment", {
    p_order_id: order.id,
    p_customer_id: customerId,
    p_utr_reference: parsedReference.data,
    p_evidence_path: evidencePath,
  });
  if (error) {
    if (evidencePath) {
      const { error: cleanupError } = await adminClient.storage
        .from("nexora-private-files")
        .remove([evidencePath]);
      if (cleanupError) {
        console.error("Could not remove unlinked payment evidence.", cleanupError);
      }
    }
    if (error.code === "P0002") {
      return NextResponse.json({ error: "Order not found.", code: "ORDER_NOT_FOUND" }, { status: 404 });
    }
    if (error.code === "P0001") {
      return NextResponse.json(
        { error: "This order already has a payment awaiting review or is no longer pending.", code: "PAYMENT_NOT_PENDING" },
        { status: 409 }
      );
    }
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "This UPI transaction reference has already been submitted.", code: "DUPLICATE_PAYMENT_REFERENCE" },
        { status: 409 }
      );
    }
    console.error("Could not save manual order payment submission.", error);
    return NextResponse.json({ error: "The payment submission could not be saved." }, { status: 500 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  const parsedReceipt = z.object({
    submission_id: z.string().uuid(),
    receipt_number: z.string(),
    amount_cents: z.number().int().positive(),
    submitted_at: z.string(),
    status: z.literal("PENDING"),
  }).safeParse(row);
  if (!parsedReceipt.success) {
    console.error("Manual order payment RPC returned an invalid receipt.");
    return NextResponse.json({ error: "The payment was submitted, but its receipt could not be loaded." }, { status: 500 });
  }

  return NextResponse.json(
    {
      receipt: {
        id: parsedReceipt.data.submission_id,
        receiptNumber: parsedReceipt.data.receipt_number,
        orderId: order.id,
        amountCents: parsedReceipt.data.amount_cents,
        utrReference: parsedReference.data,
        status: parsedReceipt.data.status,
        submittedAt: parsedReceipt.data.submitted_at,
      },
    },
    { status: 201 }
  );
}
