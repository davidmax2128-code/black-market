import { CustomerLoginExperience } from "@/components/auth/CustomerLoginExperience";

export default async function CustomerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string | string[] }>;
}) {
  const params = await searchParams;
  const reason = Array.isArray(params.reason) ? params.reason[0] ?? null : params.reason ?? null;
  return <CustomerLoginExperience reason={reason} />;
}
