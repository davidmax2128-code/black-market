import { getEnv } from "@/lib/env";

export function isAuthorizedSuperAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === getEnv().SUPER_ADMIN_EMAIL.toLowerCase();
}
