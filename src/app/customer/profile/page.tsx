import { CustomerPhoneManagement } from "@/components/customer/CustomerPhoneManagement";
import { PortalShell } from "@/components/portals/PortalShell";
import { requirePortalPageAccess } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

export default async function CustomerProfilePage() {
  const context = await requirePortalPageAccess("CUSTOMER", "customer:profile");

  return (
    <PortalShell
      portal="CUSTOMER"
      portalTitle="Customer Profile"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
      initialCustomerTab="profile"
    >
      <main className="mx-auto max-w-4xl space-y-5 p-6 sm:p-10">
        <header>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">ACCOUNT CONTACT</p>
          <h1 className="mt-1 text-2xl font-bold text-white">Customer profile</h1>
          <p className="mt-2 text-sm text-white/55">
            Manage the mobile number associated with your existing customer account.
          </p>
        </header>
        <CustomerPhoneManagement />
      </main>
    </PortalShell>
  );
}
