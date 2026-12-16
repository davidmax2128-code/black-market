import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditLog } from "@/lib/auth/audit";
import { checkRateLimit, isAllowedOrigin } from "@/lib/auth/security-utils";
import { requireApiAuth } from "@/lib/auth/guards";
import { compareReceiptEvidence, extractGpayReceipt } from "@/lib/payments/gemini-receipt";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getOptionalEnv } from "@/lib/env";

const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;
const depositSchema = z.object({
  amountCents: z.coerce.number().int().positive().max(10_000_000),
  utr: z.string().trim().min(6).max(80).transform((value) => value.toUpperCase()),
  geminiConsent: z.literal("true"),
});

type AiReview = {
  provider: "gemini";
  status: "MATCH" | "MISMATCH" | "INCONCLUSIVE" | "UNAVAILABLE" | "NOT_CONFIGURED";
  reference_match: boolean | null;
  amount_match: boolean | null;
  recipient_match: boolean | null;
  google_pay_ui_detected: boolean | null;
  extracted_reference: string | null;
  extracted_amount_cents: number | null;
  checked_at: string;
};

function isSupportedImage(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return bytes.subarray(0, 8).equals(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
  }
  if (mimeType === "image/webp") {
    return (
      bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP"
    );
  }
  return false;
}

function extensionForMimeType(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    default:
      return "webp";
  }
}

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Cross-origin rejected." }, { status: 403 });
  }

  const decision = await requireApiAuth({
    portal: "CUSTOMER",
    requiredPermission: "customer:profile",
  });
  if (!decision.allowed) {
    return NextResponse.json(
      { error: decision.message, code: decision.code },
      { status: decision.status }
    );
  }

  const userId = decision.context.userId;
  const rateCheck = await checkRateLimit(
    `wallet-deposit:${userId}`,
    5,
    10 * 60 * 1000
  );
  if (!rateCheck.allowed) {
    return NextResponse.json(
      { error: "Too many top-up submissions. Please try again later." },
      { status: 429 }
    );
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_RECEIPT_BYTES + 64 * 1024) {
    return NextResponse.json(
      { error: "Receipt upload exceeds the 5 MB limit." },
      { status: 413 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid payment upload." }, { status: 400 });
  }

  const parsed = depositSchema.safeParse({
    amountCents: form.get("amountCents"),
    utr: form.get("utr"),
    geminiConsent: form.get("geminiConsent"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payment details." },
      { status: 400 }
    );
  }

  const env = getOptionalEnv();
  const recipientUpiId = env.NEXT_PUBLIC_UPI_ID?.trim();
  if (!recipientUpiId) {
    console.error("Wallet top-ups are disabled because NEXT_PUBLIC_UPI_ID is not configured.");
    return NextResponse.json(
      { error: "Online top-ups are temporarily unavailable. Please try again later." },
      { status: 503 }
    );
  }

  const receipt = form.get("receipt");
  if (!(receipt instanceof File) || receipt.size < 1 || receipt.size > MAX_RECEIPT_BYTES) {
    return NextResponse.json(
      { error: "Upload a receipt image no larger than 5 MB." },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await receipt.arrayBuffer());
  if (!isSupportedImage(bytes, receipt.type)) {
    return NextResponse.json(
      { error: "Receipt must be a valid JPEG, PNG, or WebP image." },
      { status: 400 }
    );
  }

  const adminClient = createSupabaseAdminClient();
  const { data: existingTransaction, error: duplicateCheckError } = await adminClient
    .from("wallet_transactions")
    .select("id")
    .eq("utr", parsed.data.utr)
    .limit(1)
    .maybeSingle();
  if (duplicateCheckError) {
    return NextResponse.json(
      { error: "Unable to check whether this payment reference was already submitted." },
      { status: 500 }
    );
  }
  if (existingTransaction) {
    return NextResponse.json(
      { error: "This payment reference has already been submitted." },
      { status: 409 }
    );
  }

  const checkedAt = new Date().toISOString();
  const geminiApiKey = env.GEMINI_API_KEY?.trim();
  let aiReview: AiReview = {
    provider: "gemini",
    status: geminiApiKey ? "UNAVAILABLE" : "NOT_CONFIGURED",
    reference_match: null,
    amount_match: null,
    recipient_match: null,
    google_pay_ui_detected: null,
    extracted_reference: null,
    extracted_amount_cents: null,
    checked_at: checkedAt,
  };
  let aiMessage =
    "Gemini is not configured. This request is pending manual payment confirmation.";

  if (geminiApiKey) {
    try {
      const extraction = await extractGpayReceipt(bytes, receipt.type, geminiApiKey);
      const comparison = compareReceiptEvidence(extraction, {
        utr: parsed.data.utr,
        amountCents: parsed.data.amountCents,
        upiId: recipientUpiId,
      });
      aiReview = {
        provider: "gemini",
        status: comparison.status,
        reference_match: comparison.referenceMatch,
        amount_match: comparison.amountMatch,
        recipient_match: comparison.recipientMatch,
        google_pay_ui_detected: comparison.googlePayUiDetected,
        extracted_reference: comparison.extractedReference,
        extracted_amount_cents: comparison.extractedAmountCents,
        checked_at: checkedAt,
      };
      aiMessage =
        comparison.status === "MATCH"
          ? "AI found matching receipt details. Funds are not verified; the top-up remains pending."
          : comparison.status === "MISMATCH"
            ? "AI found a mismatch in the receipt details. The top-up remains pending."
            : "AI could not confidently match the receipt. The top-up remains pending.";
    } catch (error) {
      console.error("Gemini receipt check failed.", {
        userId,
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      aiMessage =
        "Gemini could not read this receipt. The top-up is pending manual payment confirmation.";
    }
  }

  const digest = createHash("sha256").update(bytes).digest("hex");
  const proofPath = `wallet-proofs/${userId}/${randomUUID()}.${extensionForMimeType(receipt.type)}`;
  const { error: uploadError } = await adminClient.storage
    .from("nexora-project-files")
    .upload(proofPath, bytes, {
      contentType: receipt.type,
      cacheControl: "private, max-age=0",
      upsert: false,
    });
  if (uploadError) {
    return NextResponse.json(
      { error: "Unable to securely store the payment receipt." },
      { status: 500 }
    );
  }

  const { data: transaction, error: insertError } = await adminClient
    .from("wallet_transactions")
    .insert({
      user_id: userId,
      transaction_type: "DEPOSIT",
      status: "PENDING",
      amount_cents: parsed.data.amountCents,
      utr: parsed.data.utr,
      proof_path: proofPath,
      metadata: {
        submitted_by_customer: true,
        payment_method: "GOOGLE_PAY_UPI",
        receipt_sha256: digest,
        ai_review: aiReview,
      },
    })
    .select("id")
    .single();

  if (insertError || !transaction?.id) {
    const { error: cleanupError } = await adminClient.storage
      .from("nexora-project-files")
      .remove([proofPath]);
    if (insertError?.code === "23505") {
      if (cleanupError) {
        console.error("Duplicate deposit receipt cleanup failed.", {
          userId,
          transactionCode: insertError.code,
          cleanupCode: cleanupError.name,
        });
      }
      return NextResponse.json(
        {
          error: "This payment reference has already been submitted.",
          code: "DUPLICATE_UTR",
        },
        { status: 409 }
      );
    }
    if (!insertError) {
      console.error("Wallet deposit insert returned no transaction.", { userId });
    }
    return NextResponse.json(
      {
        error: cleanupError
          ? "The deposit could not be recorded and receipt cleanup failed. Contact support."
          : "The deposit could not be recorded. Please try again.",
      },
      { status: 500 }
    );
  }

  await recordAuditLog(adminClient, {
    actorId: userId,
    action: "CUSTOMER_WALLET_DEPOSIT_SUBMITTED",
    targetAccountId: userId,
    targetResource: "wallet_transactions",
    newValue: {
      transactionId: transaction.id,
      amountCents: parsed.data.amountCents,
      aiReviewStatus: aiReview.status,
    },
  });

  return NextResponse.json({
    ok: true,
    aiStatus: aiReview.status,
    message: aiMessage,
  });
}
