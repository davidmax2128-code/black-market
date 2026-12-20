import { PortalLoginForm } from "@/components/auth/PortalLoginView";

export default async function SuperAdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[]; invite?: string | string[] }>;
}) {
  const params = await searchParams;
  const reasonKey = Array.isArray(params.reason) ? params.reason[0] ?? "" : params.reason ?? "";
  const invite = Array.isArray(params.invite) ? params.invite[0] ?? "" : params.invite ?? "";
  return (
    <PortalLoginForm
      portal="SUPER_ADMIN"
      themeVariant="command"
      reasonKey={reasonKey}
      inviteToken={invite || undefined}
    />
  );
}
