import { z } from "zod";

const optionalNonEmptyString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().min(1).optional()
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().trim().url().optional()
);

const publicEnvSchema = z
  .object({
    NEXT_PUBLIC_SUPABASE_URL: z.string().trim().url().optional(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmptyString,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalNonEmptyString,
    NEXT_PUBLIC_APP_URL: optionalUrl,
    NEXT_PUBLIC_SITE_URL: optionalUrl,
    NEXT_PUBLIC_UPI_ID: optionalNonEmptyString,
    NEXT_PUBLIC_ENABLE_3D: z.preprocess(
      (value) => {
        if (typeof value !== "string" || value.trim() === "") return "true";
        return value.trim().toLowerCase();
      },
      z.enum(["true", "false"]).default("true")
    ),
  })
  .superRefine((env, context) => {
    if (!env.NEXT_PUBLIC_SUPABASE_URL) {
      context.addIssue({
        code: "custom",
        path: ["NEXT_PUBLIC_SUPABASE_URL"],
        message: "Set a valid Supabase project URL.",
      });
    }

    if (
      !env.NEXT_PUBLIC_SUPABASE_ANON_KEY &&
      !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ) {
      context.addIssue({
        code: "custom",
        path: ["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"],
        message:
          "Set NEXT_PUBLIC_SUPABASE_ANON_KEY or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
      });
    }
  });

function throwInvalidEnvironment(
  issues: Array<{ path: PropertyKey[]; message: string }>,
  scope: string
): never {
  const details = issues
    .map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`)
    .join("\n - ");
  throw new Error(
    `Invalid ${scope} environment configuration:\n - ${details}\nSet these values in .env.local or the deployment environment settings.`
  );
}

export function getPublicEnv() {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_UPI_ID: process.env.NEXT_PUBLIC_UPI_ID,
    NEXT_PUBLIC_ENABLE_3D: process.env.NEXT_PUBLIC_ENABLE_3D,
  });

  if (!parsed.success) {
    throwInvalidEnvironment(parsed.error.issues, "public");
  }

  return parsed.data;
}

export { throwInvalidEnvironment };
