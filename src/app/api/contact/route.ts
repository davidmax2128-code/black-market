import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse } from "@/lib/api/error-response";
import {
  checkRateLimit,
  getClientMetadata,
  isAllowedOrigin,
} from "@/lib/auth/security-utils";
import type { RateLimitResult } from "@/lib/auth/security-utils";
import { sendContactEmail } from "@/lib/auth/email";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  subject: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .refine((value) => !/[\r\n]/.test(value), "Subject must be a single line."),
  message: z.string().trim().min(10).max(5000),
});

export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: "Cross-origin request rejected.", code: "ORIGIN_REJECTED" },
      { status: 403 }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 12_000) {
    return NextResponse.json(
      { error: "Contact details exceed the allowed size.", code: "PAYLOAD_TOO_LARGE" },
      { status: 413 }
    );
  }

  const { ipAddress } = getClientMetadata(request.headers);
  let rateLimit: RateLimitResult;
  try {
    rateLimit = await checkRateLimit(
      `public-contact:${ipAddress}`,
      5,
      10 * 60 * 1000
    );
  } catch (error) {
    return apiErrorResponse(error, "api/contact/rate-limit", 503, "RATE_LIMIT_UNAVAILABLE");
  }
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many messages. Please try again later.", code: "RATE_LIMITED" },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid contact details.", code: "INVALID_INPUT" },
      { status: 400 }
    );
  }
  const parsed = contactSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid contact details.",
        code: "INVALID_INPUT",
      },
      { status: 400 }
    );
  }

  let inquiryId: string;
  try {
    const { data, error } = await createSupabaseAdminClient().rpc(
      "create_public_contact_inquiry",
      {
        p_name: parsed.data.name,
        p_email: parsed.data.email,
        p_subject: parsed.data.subject,
        p_message: parsed.data.message,
      }
    );
    if (error) {
      return apiErrorResponse(error, "api/contact/persist", 500, "CONTACT_SAVE_FAILED");
    }
    if (typeof data !== "string") {
      return apiErrorResponse(
        new Error("The contact inquiry was not returned after saving."),
        "api/contact/persist",
        500,
        "CONTACT_SAVE_FAILED"
      );
    }
    inquiryId = data;
  } catch (error) {
    return apiErrorResponse(error, "api/contact/persist", 500, "CONTACT_SAVE_FAILED");
  }

  let emailNotification: "SENT" | "FAILED" = "SENT";
  try {
    await sendContactEmail(parsed.data);
  } catch (error) {
    emailNotification = "FAILED";
    console.error("[api/contact/notification] Inquiry saved; email notification failed.", error);
  }

  return NextResponse.json({ success: true, inquiryId, emailNotification }, { status: 201 });
}
