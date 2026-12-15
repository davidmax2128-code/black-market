import { z } from "zod";
import { getPublicEnv, throwInvalidEnvironment } from "@/lib/public-env";

const optionalString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional()
);

const optionalPositiveInteger = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.coerce.number().int().positive().optional()
);

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(1),
  SUPER_ADMIN_EMAIL: z.string().trim().email(),
});

const optionalServerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SUPABASE_URL: optionalString,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  NEXT_PUBLIC_APP_URL: optionalString,
  NEXT_PUBLIC_SITE_URL: optionalString,
  NEXT_PUBLIC_UPI_ID: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  ALLOWED_ORIGINS: optionalString,
  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: optionalString,
  RESEND_API_KEY: optionalString,
  EMAIL_FROM: optionalString,
  CONTACT_EMAIL: optionalString,
  GMAIL_OAUTH_CLIENT_ID: optionalString,
  GMAIL_OAUTH_CLIENT_SECRET: optionalString,
  GMAIL_OAUTH_REFRESH_TOKEN: optionalString,
  GMAIL_SENDER_EMAIL: optionalString,
  TWILIO_ACCOUNT_SID: optionalString,
  TWILIO_AUTH_TOKEN: optionalString,
  TWILIO_VERIFY_SERVICE_SID: optionalString,
  SESSION_IDLE_TIMEOUT_SECONDS: optionalPositiveInteger,
  SESSION_ABSOLUTE_LIFETIME_SECONDS: optionalPositiveInteger,
  MFA_STEPUP_WINDOW_SECONDS: optionalPositiveInteger,
  VERCEL_PROJECT_PRODUCTION_URL: optionalString,
  VERCEL_URL: optionalString,
});

export function getOptionalEnv() {
  const parsed = optionalServerEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throwInvalidEnvironment(parsed.error.issues, "optional server");
  }
  return parsed.data;
}

export function getEnv() {
  const serverParsed = serverEnvSchema.safeParse(process.env);
  if (!serverParsed.success) {
    throwInvalidEnvironment(serverParsed.error.issues, "server");
  }

  return {
    ...getPublicEnv(),
    ...getOptionalEnv(),
    ...serverParsed.data,
  };
}

export function validateEnv(): void {
  getEnv();
}

export type ServerEnv = ReturnType<typeof getEnv>;
