import { PortalShell } from "@/components/portals/PortalShell";
import { ProductPricingClient } from "@/components/admin/ProductPricingClient";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function AdminProductPricingPage() {
  const context = await requirePortalPageAccess("ADMIN", "products:manage");

  return (
    <PortalShell
      portal="ADMIN"
      portalTitle="Admin Portal — Product Pricing"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <ProductPricingClient />
    </PortalShell>
  );
}
