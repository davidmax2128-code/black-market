import Link from "next/link";
import {
  ArrowUpRight,
  BadgeCheck,
  KeyRound,
  Package,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Users,
} from "lucide-react";
import { requirePortalPageAccess } from "@/lib/auth/guards";
import { PortalShell } from "@/components/portals/PortalShell";
import { SuperAdminCommandCenter } from "@/components/admin/SuperAdminCommandCenter";

export const dynamic = "force-dynamic";

export default async function AdminPortalPage() {
  const context = await requirePortalPageAccess("SUPER_ADMIN", "portal:admin");

  return (
    <PortalShell
      portal="SUPER_ADMIN"
      portalTitle="Super Admin Portal"
      email={context.email}
      fullName={context.profile.full_name}
      role={context.role}
      aal={context.aal}
    >
      <div className="admin-overview">
        <header className="admin-overview-header">
          <div>
            <p className="admin-overview-kicker">
              <span />
              Super Admin command
              <span className="admin-overview-kicker-divider">/</span>
              Operations overview
            </p>
            <h1>Business operations, at a glance.</h1>
            <p className="admin-overview-intro">
              Manage studio delivery, review access, and keep essential
              operations moving from one secure workspace.
            </p>
          </div>
          {context.role === "SUPER_ADMIN" && (
            <Link
              href="/admin/security"
              className="admin-overview-security-link"
            >
              <span className="admin-overview-security-icon">
                <ShieldAlert className="h-4 w-4" />
              </span>
              <span>
                <strong>Security command</strong>
                <small>Access, sessions, and alerts</small>
              </span>
              <ArrowUpRight className="admin-overview-security-arrow h-4 w-4" />
            </Link>
          )}
        </header>

        <section className="admin-overview-stats" aria-label="Workspace status">
          <article className="admin-overview-stat">
            <span className="admin-overview-stat-icon admin-overview-stat-icon-cyan">
              <BadgeCheck className="h-5 w-5" />
            </span>
            <div>
              <p>Active permissions</p>
              <strong>{context.permissions.length}</strong>
              <small>Verified for this session</small>
            </div>
          </article>
          <article className="admin-overview-stat">
            <span className="admin-overview-stat-icon admin-overview-stat-icon-green">
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <p>Authentication</p>
              <strong>{context.aal.toUpperCase()}</strong>
              <small>Session assurance level</small>
            </div>
          </article>
          <article className="admin-overview-stat">
            <span className="admin-overview-stat-icon admin-overview-stat-icon-violet">
              <KeyRound className="h-5 w-5" />
            </span>
            <div>
              <p>Access role</p>
              <strong>{context.role.replace(/_/g, " ")}</strong>
              <small>Role-scoped workspace access</small>
            </div>
          </article>
        </section>

        {context.role === "SUPER_ADMIN" && (
          <section className="mt-8">
            <SuperAdminCommandCenter />
          </section>
        )}

        <section className="admin-overview-modules" aria-labelledby="admin-modules-title">
          <div className="admin-overview-section-heading">
            <div>
              <p>Workspace</p>
              <h2 id="admin-modules-title">Operations modules</h2>
            </div>
            <span>Core responsibilities</span>
          </div>
          <div className="admin-overview-module-grid">
            <Link
              href="/admin/products"
              className="admin-overview-module admin-overview-module-link"
              aria-label="Manage products and pricing"
            >
              <span className="admin-overview-module-icon admin-overview-module-icon-cyan">
                <Package className="h-5 w-5" />
              </span>
              <p className="admin-overview-module-label">Catalog</p>
              <h3>Products &amp; pricing</h3>
              <p className="admin-overview-module-description">
                Review catalog products and update INR prices for future
                customer orders.
              </p>
              <span className="admin-overview-module-foot">
                Manage product pricing
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Link>
            <Link href="/admin/projects" className="admin-overview-module admin-overview-module-link" aria-label="Manage project assignments and deliverables">
              <span className="admin-overview-module-icon admin-overview-module-icon-violet">
                <ShoppingBag className="h-5 w-5" />
              </span>
              <p className="admin-overview-module-label">Delivery</p>
              <h3>Orders &amp; assignments</h3>
              <p className="admin-overview-module-description">
                Coordinate client orders, worker assignments, and submitted
                deliverables.
              </p>
              <span className="admin-overview-module-foot">Review project queue and assignments <ArrowUpRight className="h-3.5 w-3.5" /></span>
            </Link>
            <Link
              href="/admin/completed-work"
              className="admin-overview-module admin-overview-module-link"
              aria-label="Review completed work approvals"
            >
              <span className="admin-overview-module-icon admin-overview-module-icon-green">
                <BadgeCheck className="h-5 w-5" />
              </span>
              <p className="admin-overview-module-label">Delivery governance</p>
              <h3>Completed work approvals</h3>
              <p className="admin-overview-module-description">
                Review submitted work, approve deliverables and compensation
                terms, or request revisions.
              </p>
              <span className="admin-overview-module-foot">
                Open approval queue
                <ArrowUpRight className="h-3.5 w-3.5" />
              </span>
            </Link>
            <article className="admin-overview-module">
              <span className="admin-overview-module-icon admin-overview-module-icon-green">
                <Users className="h-5 w-5" />
              </span>
              <p className="admin-overview-module-label">Governance</p>
              <h3>Access boundaries</h3>
              <p className="admin-overview-module-description">
                Super Admin has governance access across portals and the security
                command.
              </p>
              <span className="admin-overview-module-foot">Role-scoped access</span>
            </article>
          </div>
        </section>

        <section className="admin-overview-permissions" aria-labelledby="admin-permissions-title">
          <div className="admin-overview-permissions-heading">
            <div>
              <p>Access overview</p>
              <h2 id="admin-permissions-title">Your active permissions</h2>
              <span>Permissions are checked by the server for each request.</span>
            </div>
            <span className="admin-overview-permissions-count">
              <ShieldCheck className="h-4 w-4" />
              {context.permissions.length} enabled
            </span>
          </div>
          <div className="admin-overview-permission-list">
            {context.permissions.map((perm) => (
              <span
                key={perm}
                className="admin-overview-permission"
              >
                {perm}
              </span>
            ))}
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
