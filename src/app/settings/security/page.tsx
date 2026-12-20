import { redirect } from "next/navigation";
import { PORTAL_CONFIG, ROLE_TO_DEFAULT_PORTAL } from "@/lib/auth/constants";
import { getAuthContext } from "@/lib/auth/session";
import { PortalShell } from "@/components/portals/PortalShell";
import { SecuritySettingsClient } from "@/components/security/SecuritySettingsClient";

export const dynamic = "force-dynamic";

export default async function SecuritySettingsPage() {
  const { context } = await getAuthContext();
  if (!context) {
    redirect("/customer/login?reason=auth_required");
  }

  if (context.role === "SUPER_ADMIN" && context.aal !== "aal2") {
    redirect(
      context.hasVerifiedTotpFactor
        ? "/auth/mfa/verify?next=/settings/security"
        : "/auth/mfa/enroll"
    );
  }

  const portal = ROLE_TO_DEFAULT_PORTAL[context.role];

  return (
    <PortalShell
      portal={portal}
      portalTitle={`${PORTAL_CONFIG[portal].name} — Security Settings`}
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#F8FAFC]">
          Account Security &amp; Session Management
        </h1>
        <p className="text-sm text-[#F8FAFC]/70 mt-1">
          {context.role === "SUPER_ADMIN"
            ? "Manage authenticator factors, recovery codes, and active devices."
            : context.role === "CUSTOMER"
              ? "Manage optional authenticator protection and active devices."
              : "Review active devices and manage your employee account sessions."}
        </p>
      </div>
      <SecuritySettingsClient />
    </PortalShell>
  );
}
