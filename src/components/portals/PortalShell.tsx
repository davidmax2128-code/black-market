"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  Command,
  Headphones,
  HeartHandshake,
  LayoutDashboard,
  Loader2,
  LockKeyhole,
  LogOut,
  Menu,
  MessageCircle,
  Package,
  ReceiptText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import { PORTAL_CONFIG } from "@/lib/auth/constants";
import type { AalLevel, AppRole, PortalType } from "@/lib/types/auth";

interface PortalShellProps {
  portal: PortalType;
  portalTitle: string;
  email: string;
  fullName: string;
  role: AppRole;
  aal: AalLevel;
  children: React.ReactNode;
  notificationCount?: number;
}

export function PortalShell({
  portal,
  portalTitle,
  email,
  fullName,
  role,
  aal,
  children,
  notificationCount = 0,
}: PortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [customerSidebarCollapsed, setCustomerSidebarCollapsed] = useState(false);
  const [customerOverviewOpen, setCustomerOverviewOpen] = useState(true);
  const [activeCustomerTab, setActiveCustomerTab] = useState("dashboard");
  const reducedMotion = useReducedMotion();
  const config = PORTAL_CONFIG[portal];
  const displayName = fullName || email;
  const initials = displayName
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  const navigation = [
    {
      href: config.dashboardPath,
      label: "Overview",
      icon: LayoutDashboard,
    },
    ...(portal === "WORKER"
      ? [
          { href: "/worker/tasks", label: "Tasks", icon: Package },
          { href: "/worker/deliverables", label: "Deliverables", icon: Package },
          { href: "/worker/completed-projects", label: "Completed projects", icon: ReceiptText },
          { href: "/worker/messages", label: "Messages", icon: Headphones },
          { href: "/worker/notifications", label: "Notifications", icon: Bell },
          { href: "/worker/profile", label: "Profile", icon: UserRound },
          { href: "/worker/settings", label: "Settings", icon: Settings },
        ]
      : []),
    ...(portal === "FINANCE"
      ? [
          {
            href: "/finance/customers",
            label: "Customer directory",
            icon: UserRound,
          },
          {
            href: "/finance/workers",
            label: "Worker directory",
            icon: UserRound,
          },
          {
            href: "/finance/completed-work",
            label: "Completed work",
            icon: Package,
          },
          {
            href: "/finance#finance-reports",
            label: "Reports",
            icon: LayoutDashboard,
          },
          {
            href: "/finance#finance-transactions",
            label: "Transactions",
            icon: ReceiptText,
          },
        ]
      : []),
    ...(role === "SUPER_ADMIN"
      ? [
          {
            href: "/admin/customers",
            label: "Customer directory",
            icon: UserRound,
          },
          {
            href: "/admin/workers",
            label: "Worker directory",
            icon: UserRound,
          },
          {
            href: "/admin/completed-work",
            label: "Completed work",
            icon: Package,
          },
          {
            href: "/admin/security",
            label: "Security command",
            icon: ShieldAlert,
          },
        ]
      : []),
    ...(portal === "ADMIN" && (role === "ADMIN" || role === "SUPER_ADMIN")
      ? [{ href: "/admin/communications", label: "Project communications", icon: MessageCircle }]
      : []),
    {
      href: "/settings/security",
      label: "Security settings",
      icon: LockKeyhole,
    },
  ];

  async function handleLogout(allDevices = false) {
    setLoggingOut(true);
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allDevices }),
    });
    router.push(`/${portal.toLowerCase()}/login`);
    router.refresh();
  }

  useEffect(() => {
    if (portal !== "CUSTOMER") return;
    const onTabChange = (event: Event) => {
      const customEvent = event as CustomEvent<string>;
      setActiveCustomerTab(customEvent.detail);
      setCustomerOverviewOpen(true);
    };
    window.addEventListener("nexora:open-tab", onTabChange);
    return () => window.removeEventListener("nexora:open-tab", onTabChange);
  }, [portal]);

  if (portal === "CUSTOMER") {
    const customerNavigation = [
      {
        href: "/customer",
        label: "Overview",
        icon: LayoutDashboard,
        children: [
          { tab: "dashboard", label: "Dashboard", icon: LayoutDashboard },
          { tab: "wallet", label: "Wallet", icon: WalletCards },
          { tab: "new-order", label: "New order", icon: ShoppingBag },
          { tab: "orders", label: "Orders", icon: Package },
          { tab: "projects", label: "Projects", icon: Package },
          { tab: "invoices", label: "Purchase history", icon: ReceiptText },
          { tab: "profile", label: "Profile", icon: UserRound },
          { tab: "settings", label: "Settings", icon: Settings },
          { tab: "support", label: "Support", icon: Headphones },
          { tab: "feedback", label: "Feedback", icon: HeartHandshake },
        ],
      },
    ];

    const customerNav = (
      <nav aria-label="Customer workspace navigation" className="customer-sidebar-nav">
        {customerNavigation.map(({ href, label, icon: Icon, children }) => {
          const active =
            href === "/customer"
              ? pathname === "/customer"
              : pathname.startsWith(href);
          return (
            <div key={href} className="customer-sidebar-group">
              <button
                type="button"
                aria-current={active ? "page" : undefined}
                aria-expanded={customerOverviewOpen}
                className={active ? "is-active" : ""}
                onClick={() => {
                  setCustomerOverviewOpen((open) => !open);
                  if (active) {
                    window.dispatchEvent(
                      new CustomEvent("nexora:open-tab", { detail: "dashboard" })
                    );
                  }
                }}
              >
                <Icon />
                <span>{label}</span>
                <motion.span
                  className="customer-sidebar-chevron"
                  animate={{ rotate: customerOverviewOpen ? 90 : 0 }}
                  transition={{ duration: reducedMotion ? 0 : 0.22 }}
                >
                  <ChevronRight />
                </motion.span>
              </button>
              <AnimatePresence initial={false}>
                {customerOverviewOpen && !customerSidebarCollapsed && (
                  <motion.div
                    className="customer-sidebar-submenu"
                    initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {children.map(({ tab, label: childLabel, icon: ChildIcon }, index) => (
                      <motion.button
                        type="button"
                        key={tab}
                        title={childLabel}
                        initial={reducedMotion ? false : { opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: reducedMotion ? 0 : 0.18, delay: reducedMotion ? 0 : index * 0.035 }}
                        className={activeCustomerTab === tab ? "is-active" : ""}
                        onClick={() => {
                          if (tab === "profile") {
                            router.push("/customer/profile");
                            setMobileNavOpen(false);
                            return;
                          }
                          window.dispatchEvent(
                            new CustomEvent("nexora:open-tab", { detail: tab })
                          );
                          setMobileNavOpen(false);
                        }}
                      >
                        <ChildIcon />
                        <span>{childLabel}</span>
                        {activeCustomerTab === tab && (
                          <motion.span
                            layoutId="customer-sidebar-active"
                            className="customer-sidebar-active-indicator"
                          />
                        )}
                      </motion.button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
        <Link
          href="/customer/messages"
          aria-current={pathname.startsWith("/customer/messages") ? "page" : undefined}
          className={pathname.startsWith("/customer/messages") ? "is-active" : ""}
          onClick={() => setMobileNavOpen(false)}
        >
          <MessageCircle />
          <span>Project messages</span>
        </Link>
      </nav>
    );

    const accountCard = (
      <div className="customer-sidebar-account">
        <div>
          <span>{initials}</span>
          <p>
            <strong>{displayName}</strong>
            <small>{role}</small>
          </p>
        </div>
        <div>
          <span><ShieldCheck /> {aal.toUpperCase()} session</span>
          <button type="button" onClick={() => handleLogout(false)} disabled={loggingOut}>
            {loggingOut ? <Loader2 /> : <LogOut />}
            Sign out
          </button>
        </div>
      </div>
    );

    return (
      <div className={`customer-shell ${customerSidebarCollapsed ? "is-collapsed" : ""}`}>
        <aside className="customer-sidebar">
          <div className="customer-sidebar-brand">
            <Link href="/customer" aria-label="NEXORA customer workspace">
              <span><Command /></span>
              <div>
                <strong>NEXORA</strong>
                <small>Digital Studio</small>
              </div>
            </Link>
            <button
              type="button"
              aria-label={customerSidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCustomerSidebarCollapsed((collapsed) => !collapsed)}
            >
              {customerSidebarCollapsed ? <ChevronRight /> : <ChevronLeft />}
            </button>
          </div>

          <p className="customer-sidebar-label">Workspace</p>
          {customerNav}

          <div className="customer-sidebar-protected">
            <span><ShieldCheck /></span>
            <div>
              <strong>Protected workspace</strong>
              <p>Access is verified on the server for every request.</p>
            </div>
          </div>
          {accountCard}
        </aside>

        <AnimatePresence>
          {mobileNavOpen && (
          <motion.div
            className="customer-mobile-overlay"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />
            <motion.aside
              initial={reducedMotion ? false : { x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: reducedMotion ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="customer-sidebar-brand">
                <Link href="/customer" onClick={() => setMobileNavOpen(false)}>
                  <span><Command /></span>
                  <div><strong>NEXORA</strong><small>Digital Studio</small></div>
                </Link>
                <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}>
                  <X />
                </button>
              </div>
              <p className="customer-sidebar-label">Workspace</p>
              {customerNav}
              <div className="customer-sidebar-protected">
                <span><ShieldCheck /></span>
                <div><strong>Protected workspace</strong><p>Server-verified access.</p></div>
              </div>
              {accountCard}
            </motion.aside>
          </motion.div>
          )}
        </AnimatePresence>

        <div className="customer-main">
          <header className="customer-topbar">
            <div>
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => {
                  setCustomerSidebarCollapsed(false);
                  setMobileNavOpen(true);
                }}
              >
                <Menu />
              </button>
              <span>
                <small>NEXORA / CLIENT WORKSPACE</small>
                <strong>{portalTitle}</strong>
              </span>
            </div>
            <div>
              <span className="customer-security-badge"><ShieldCheck /> {aal.toUpperCase()}</span>
              <button
                type="button"
                className="customer-topbar-bell"
                aria-label={`${notificationCount} unread notifications`}
                onClick={() =>
                  window.dispatchEvent(new Event("nexora:open-notifications"))
                }
              >
                <Bell />
                {notificationCount > 0 && <i>{notificationCount > 9 ? "9+" : notificationCount}</i>}
              </button>
              <button
                type="button"
                className="customer-topbar-profile"
                aria-label="Open profile"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent<"profile">("nexora:open-tab", {
                      detail: "profile",
                    })
                  )
                }
              >
                <span>{initials}</span>
                <small>{email}</small>
              </button>
            </div>
          </header>
          <main>{children}</main>
        </div>
      </div>
    );
  }

  function renderNavigation() {
    return navigation.map(({ href, label, icon: Icon }) => {
      const active =
        pathname === href || (href !== config.dashboardPath && pathname.startsWith(`${href}/`));

      return (
        <Link
          key={href}
          href={href}
          onClick={() => setMobileNavOpen(false)}
          aria-current={active ? "page" : undefined}
          className={`admin-portal-nav-link group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
            active
              ? "bg-white/[0.08] text-white shadow-[inset_2px_0_0_0_#22D3EE]"
              : "text-slate-400 hover:bg-white/[0.045] hover:text-slate-100"
          }`}
        >
          <Icon
            className={`admin-portal-nav-icon h-4 w-4 ${
              active ? "text-[#22D3EE]" : "text-slate-500 group-hover:text-slate-300"
            }`}
          />
          {label}
        </Link>
      );
    });
  }

  function renderAccountCard() {
    return (
      <div className="admin-portal-account rounded-2xl border border-white/[0.08] bg-white/[0.035] p-3.5">
        <div className="flex items-center gap-3">
          <span className="admin-portal-account-initials flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#1677FF]/15 text-xs font-bold text-[#8EC5FF]">
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-100">
              {displayName}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-500">{role}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-white/[0.07] pt-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            {aal.toUpperCase()} session
          </span>
          <button
            type="button"
            onClick={() => handleLogout(false)}
            disabled={loggingOut}
            className="admin-portal-signout inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition-colors hover:bg-red-400/10 hover:text-red-200 disabled:opacity-60"
          >
            {loggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            Sign out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`nexora-grid-bg min-h-screen ${portal === "ADMIN" ? "admin-portal-shell" : ""}`}>
      <aside className="nexora-sidebar fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-white/[0.07] px-5 py-6 lg:flex">
        <Link
          href={config.dashboardPath}
          className="mb-9 inline-flex items-center gap-3 rounded-xl focus-visible:outline-offset-4"
        >
          <span className="admin-portal-brand-icon flex h-10 w-10 items-center justify-center rounded-xl border border-[#1677FF]/30 bg-[#1677FF]/10 text-[#62C7FF]">
            <Building2 className="h-5 w-5" />
          </span>
          <span>
            <span className="block text-sm font-extrabold tracking-[0.18em] text-white">
              NEXORA
            </span>
            <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.16em] text-slate-500">
              Digital Studio
            </span>
          </span>
        </Link>

        <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-600">
          Workspace
        </div>
        <nav aria-label="Portal navigation" className="space-y-1">
          {renderNavigation()}
        </nav>

        <div className="mt-auto space-y-4">
          <div className="admin-portal-protected rounded-2xl border border-[#22D3EE]/10 bg-[#22D3EE]/[0.035] p-3.5">
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <span className="admin-portal-security-dot h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.65)]" />
              Protected workspace
            </p>
            <p className="mt-1.5 pl-3.5 text-[11px] leading-relaxed text-slate-500">
              Access is verified on the server for every portal request.
            </p>
          </div>
          {renderAccountCard()}
        </div>
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />
          <aside className="nexora-sidebar relative flex h-full w-[min(20rem,85vw)] flex-col border-r border-white/10 px-5 py-6 shadow-2xl">
            <div className="mb-8 flex items-center justify-between">
              <Link
                href={config.dashboardPath}
                onClick={() => setMobileNavOpen(false)}
                className="inline-flex items-center gap-3"
              >
                <span className="admin-portal-brand-icon flex h-10 w-10 items-center justify-center rounded-xl border border-[#1677FF]/30 bg-[#1677FF]/10 text-[#62C7FF]">
                  <Building2 className="h-5 w-5" />
                </span>
                <span className="text-sm font-extrabold tracking-[0.18em] text-white">
                  NEXORA
                </span>
              </Link>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-600">
              Workspace
            </div>
            <nav aria-label="Portal navigation" className="space-y-1">
              {renderNavigation()}
            </nav>
            <div className="mt-auto">{renderAccountCard()}</div>
          </aside>
        </div>
      )}

      <div className={`min-h-screen lg:pl-72 ${portal === "ADMIN" ? "admin-portal-layout" : ""}`}>
        <header className="admin-portal-topbar sticky top-0 z-20 border-b border-white/[0.07] bg-[#090F1B]/80 backdrop-blur-xl">
          <div className="mx-auto flex h-[4.5rem] max-w-[1500px] items-center justify-between gap-4 px-4 sm:px-7 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                aria-expanded={mobileNavOpen}
                onClick={() => setMobileNavOpen(true)}
                className="admin-portal-menu-button inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07] lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-semibold uppercase tracking-[0.17em] text-slate-500">
                  NEXORA <span className="px-1 text-slate-700">/</span>{" "}
                  {config.badge}
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-slate-100">
                  {portalTitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold sm:text-[11px] ${
                  aal === "aal2"
                    ? "border-emerald-500/20 bg-emerald-500/[0.08] text-emerald-300"
                    : "border-amber-500/20 bg-amber-500/[0.08] text-amber-200"
                } admin-portal-aal admin-portal-aal-${aal}`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {aal.toUpperCase()}
              </span>
              <span className="hidden max-w-48 truncate text-xs text-slate-400 sm:inline">
                {email}
              </span>
            </div>
          </div>
        </header>

        <main className={`mx-auto w-full max-w-[1500px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10 ${portal === "ADMIN" ? "admin-portal-content" : ""}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
