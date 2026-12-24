"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bell,
  Building2,
  ChevronLeft,
  ChevronRight,
  Command,
  CreditCard,
  Headphones,
  HeartHandshake,
  Inbox,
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
  Sparkles,
  UserRound,
  X,
  XCircle,
} from "lucide-react";
import { PORTAL_CONFIG } from "@/lib/auth/constants";
import {
  getCustomerTabNavigationHref,
  resolveCustomerWorkspaceTab,
  type CustomerWorkspaceTab,
} from "@/lib/customer/navigation";
import { formatCustomerName } from "@/components/customer/workspace/workspace-model";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { MotionPreferenceSelect } from "@/components/ui/MotionPreferenceSelect";
import type { AalLevel, AppRole, PortalType } from "@/lib/types/auth";
import { MOTION_TOKENS } from "@/lib/motion";
import { useMotionSafe } from "@/lib/use-motion-safe";
import { PwaInstallButton } from "@/components/pwa/PwaInstallButton";
import { CustomerCommandPaletteTrigger } from "@/components/customer/CustomerCommandPaletteTrigger";

const CustomerCommandPalette = dynamic(
  () =>
    import("@/components/customer/CustomerCommandPalette").then(
      (module) => module.CustomerCommandPalette
    ),
  { ssr: false }
);
const CustomerMoreSheet = dynamic(
  () =>
    import("@/components/customer/CustomerMoreSheet").then(
      (module) => module.CustomerMoreSheet
    ),
  { ssr: false }
);

interface PortalShellProps {
  portal: PortalType;
  portalTitle: string;
  email: string;
  fullName: string;
  role: AppRole;
  aal: AalLevel;
  children: React.ReactNode;
  notificationCount?: number;
  initialCustomerTab?: CustomerWorkspaceTab;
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
  initialCustomerTab,
}: PortalShellProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [customerUserMenuOpen, setCustomerUserMenuOpen] = useState(false);
  const [customerCommandPaletteOpen, setCustomerCommandPaletteOpen] = useState(false);
  const [customerSidebarCollapsed, setCustomerSidebarCollapsed] = useState(false);
  const [customerOverviewOpen, setCustomerOverviewOpen] = useState(true);
  const [customerIntroVisible, setCustomerIntroVisible] = useState(false);
  const [activeCustomerTab, setActiveCustomerTab] =
    useState<CustomerWorkspaceTab>(initialCustomerTab ?? "dashboard");
  const customerUserMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const { reducedMotion, pauseAnimations, setPauseAnimations } = useMotionSafe();
  const config = PORTAL_CONFIG[portal];
  const displayName =
    portal === "CUSTOMER" &&
    fullName &&
    fullName === fullName.toLocaleLowerCase()
      ? formatCustomerName(fullName)
      : fullName || email;
  const initials = displayName
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  useEffect(() => {
    if (portal !== "CUSTOMER" || reducedMotion) return;
    try {
      if (window.sessionStorage.getItem("nexora-customer-intro-seen")) return;
      window.sessionStorage.setItem("nexora-customer-intro-seen", "true");
      setCustomerIntroVisible(true);
    } catch (error) {
      console.warn("Unable to persist the customer intro preference.", error);
    }
  }, [portal, reducedMotion]);

  useEffect(() => {
    if (!customerIntroVisible) return;
    const timeout = window.setTimeout(
      () => setCustomerIntroVisible(false),
      860
    );
    return () => window.clearTimeout(timeout);
  }, [customerIntroVisible]);

  useEffect(() => {
    if (portal !== "CUSTOMER") return;
    const openPaletteOnShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setMobileMoreOpen(false);
        setCustomerCommandPaletteOpen(true);
      }
    };
    window.addEventListener("keydown", openPaletteOnShortcut);
    return () => window.removeEventListener("keydown", openPaletteOnShortcut);
  }, [portal]);

  useEffect(() => {
    if (!customerUserMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setCustomerUserMenuOpen(false);
      customerUserMenuTriggerRef.current?.focus();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [customerUserMenuOpen]);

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
          { href: "/worker/support", label: "Support tickets", icon: HeartHandshake },
          { href: "/worker/inquiries", label: "Contact inquiries", icon: Inbox },
          { href: "/worker/notifications", label: "Notifications", icon: Bell },
          { href: "/worker/profile", label: "Profile", icon: UserRound },
          { href: "/worker/settings", label: "Settings", icon: Settings },
        ]
      : []),
    ...(portal === "FINANCE"
      ? [
          {
            href: "/finance/order-payments",
            label: "Payment verification",
            icon: ShieldCheck,
          },
          {
            href: "/finance/order-cancellations",
            label: "Cancellation requests",
            icon: XCircle,
          },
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
            href: "/admin/projects#deliverables",
            label: "Project approvals",
            icon: Package,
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
          {
            href: "/admin/inquiries",
            label: "Public inquiries",
            icon: Inbox,
          },
          {
            href: "/finance",
            label: "Finance command",
            icon: CreditCard,
          },
        ]
      : []),
    ...(portal === "SUPER_ADMIN" && role === "SUPER_ADMIN"
      ? [
          { href: "/admin/communications", label: "Project communications", icon: MessageCircle },
          { href: "/admin/support", label: "Customer support", icon: Headphones },
        ]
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
    router.push(config.loginPath);
    router.refresh();
  }

  useEffect(() => {
    if (portal !== "CUSTOMER") return;
    const onTabChange = (event: Event) => {
      const customEvent = event as CustomEvent<CustomerWorkspaceTab>;
      setActiveCustomerTab(resolveCustomerWorkspaceTab(customEvent.detail));
      setCustomerOverviewOpen(true);
    };
    const onPopState = () => {
      const tab = new URLSearchParams(window.location.search).get("tab") ?? undefined;
      setActiveCustomerTab(resolveCustomerWorkspaceTab(tab));
      setCustomerOverviewOpen(true);
    };
    window.addEventListener("nexora:open-tab", onTabChange);
    window.addEventListener("nexora:active-tab", onTabChange);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("nexora:open-tab", onTabChange);
      window.removeEventListener("nexora:active-tab", onTabChange);
      window.removeEventListener("popstate", onPopState);
    };
  }, [portal]);

  function selectCustomerTab(tab: CustomerWorkspaceTab) {
    setActiveCustomerTab(tab);
    setCustomerOverviewOpen(true);
    setMobileNavOpen(false);
    setMobileMoreOpen(false);
    setCustomerUserMenuOpen(false);

    const href = getCustomerTabNavigationHref(pathname, tab);
    if (href) {
      router.push(href);
      return;
    }

    window.dispatchEvent(
      new CustomEvent<CustomerWorkspaceTab>("nexora:open-tab", {
        detail: tab,
      })
    );
  }

  function openCustomerCommandPalette() {
    setMobileMoreOpen(false);
    setCustomerCommandPaletteOpen(true);
  }

  if (portal === "CUSTOMER") {
    const customerNavigation = [
      {
        href: "/customer",
        label: "Overview",
        icon: LayoutDashboard,
        children: [
          { tab: "dashboard", label: "Dashboard", icon: LayoutDashboard },
          { tab: "new-order", label: "New order", icon: ShoppingBag },
          { tab: "orders", label: "Orders", icon: Package },
          { tab: "projects", label: "Projects", icon: Package },
          { tab: "invoices", label: "Purchase history", icon: ReceiptText },
          { tab: "profile", label: "Profile", icon: UserRound },
          { tab: "settings", label: "Settings", icon: Settings },
          { tab: "notifications", label: "Notifications", icon: Bell },
          { tab: "support", label: "Support", icon: Headphones },
          { tab: "feedback", label: "Feedback", icon: HeartHandshake },
        ],
      },
    ] as const;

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
                title={customerSidebarCollapsed ? label : undefined}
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
                  transition={{
                    duration: reducedMotion
                      ? MOTION_TOKENS.duration.instant
                      : MOTION_TOKENS.duration.standard,
                  }}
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
                    transition={{
                      duration: reducedMotion
                        ? MOTION_TOKENS.duration.instant
                        : MOTION_TOKENS.duration.base,
                      ease: MOTION_TOKENS.easing.standard,
                    }}
                  >
                    {children.map(({ tab, label: childLabel, icon: ChildIcon }, index) => (
                      <motion.button
                        type="button"
                        key={tab}
                        title={childLabel}
                        initial={reducedMotion ? false : { opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: reducedMotion
                            ? MOTION_TOKENS.duration.instant
                            : MOTION_TOKENS.duration.fast,
                          delay: reducedMotion
                            ? 0
                            : index * MOTION_TOKENS.stagger.compact,
                          ease: MOTION_TOKENS.easing.standard,
                        }}
                        className={activeCustomerTab === tab ? "is-active" : ""}
                        onClick={() => selectCustomerTab(tab)}
                      >
                        <ChildIcon />
                        <span>{childLabel}</span>
                        {activeCustomerTab === tab && (
                          <motion.span
                            layoutId="customer-sidebar-active"
                            className="customer-sidebar-active-indicator"
                            transition={
                              reducedMotion
                                ? { duration: MOTION_TOKENS.duration.instant }
                                : MOTION_TOKENS.spring.card
                            }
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
          title={customerSidebarCollapsed ? "Project messages" : undefined}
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
      <div
        className={`customer-shell ${customerSidebarCollapsed ? "is-collapsed" : ""}`}
        onPointerMove={
          reducedMotion
            ? undefined
            : (event) => {
                if (!window.matchMedia("(pointer: fine)").matches) return;
                event.currentTarget.style.setProperty("--pointer-x", `${event.clientX}px`);
                event.currentTarget.style.setProperty("--pointer-y", `${event.clientY}px`);
              }
        }
        onPointerLeave={(event) => {
          event.currentTarget.style.setProperty("--pointer-x", "50vw");
          event.currentTarget.style.setProperty("--pointer-y", "50vh");
        }}
      >
        <AnimatePresence>
          {customerIntroVisible && (
            <motion.div
              className="customer-first-visit-intro"
              role="status"
              aria-live="polite"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: MOTION_TOKENS.duration.fast }}
            >
              <div>
                <span><Sparkles aria-hidden="true" /></span>
                <p>Black Market Digital Studio · Your workspace, in focus.</p>
                <button
                  type="button"
                  onClick={() => setCustomerIntroVisible(false)}
                >
                  Skip intro
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <aside className="customer-sidebar">
          <div className="customer-sidebar-brand">
            <Link href="/customer" aria-label="Black Market customer workspace">
              <span><Command /></span>
              <div>
                <strong>Black Market</strong>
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
            transition={{
              duration: reducedMotion
                ? MOTION_TOKENS.duration.instant
                : MOTION_TOKENS.duration.fast,
              ease: MOTION_TOKENS.easing.standard,
            }}
          >
            <button type="button" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)} />
            <motion.aside
              initial={reducedMotion ? false : { x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{
                duration: reducedMotion
                  ? MOTION_TOKENS.duration.instant
                  : MOTION_TOKENS.duration.base,
                ease: MOTION_TOKENS.easing.standard,
              }}
            >
              <div className="customer-sidebar-brand">
                <Link href="/customer" onClick={() => setMobileNavOpen(false)}>
                  <span><Command /></span>
                  <div><strong>Black Market</strong><small>Digital Studio</small></div>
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
                aria-expanded={mobileNavOpen}
                onClick={() => {
                  setCustomerSidebarCollapsed(false);
                  setMobileNavOpen(true);
                }}
              >
                <Menu />
              </button>
              <span>
                <small>Black Market / CLIENT WORKSPACE</small>
                <strong>{portalTitle}</strong>
              </span>
            </div>
            <div className="customer-topbar-actions">
              <span
                className="customer-security-badge"
                role="status"
                aria-label={`Security: ${aal === "aal2" ? "Enhanced" : "Standard"}`}
                title={aal === "aal2" ? "Your session has completed multi-factor verification." : "Your session is authenticated, but has not completed multi-factor verification."}
              >
                <ShieldCheck aria-hidden="true" />
                <span>
                  Security: {aal === "aal2" ? "Enhanced" : "Standard"}
                </span>
              </span>
              <button
                type="button"
                className="customer-motion-toggle"
                aria-label={pauseAnimations ? "Resume animations" : "Pause animations"}
                aria-pressed={pauseAnimations}
                title={pauseAnimations ? "Resume animations" : "Pause animations"}
                data-tooltip={pauseAnimations ? "Resume animations" : "Pause animations"}
                onClick={() => setPauseAnimations(!pauseAnimations)}
              >
                <Activity aria-hidden="true" />
                <span>Motion</span>
              </button>
              <ThemeToggle />
              {portal === "CUSTOMER" && <PwaInstallButton />}
              <CustomerCommandPaletteTrigger
                onClick={openCustomerCommandPalette}
              />
              <button
                type="button"
                className="customer-topbar-bell"
                aria-label={`Open notifications; ${notificationCount} unread`}
                aria-controls="customer-notification-popover"
                title={`${notificationCount} unread notifications`}
                onClick={(event) =>
                  window.dispatchEvent(
                    new CustomEvent("nexora:open-notifications", {
                      detail: event.currentTarget,
                    })
                  )
                }
              >
                <Bell />
                {notificationCount > 0 && <i>{notificationCount > 9 ? "9+" : notificationCount}</i>}
              </button>
              <div className="customer-user-menu">
                <button
                  type="button"
                  className="customer-topbar-profile"
                  ref={customerUserMenuTriggerRef}
                  aria-label={`Open account menu for ${displayName}`}
                  title="Account"
                  aria-expanded={customerUserMenuOpen}
                  aria-haspopup="true"
                  aria-controls="customer-account-menu"
                  onClick={() => setCustomerUserMenuOpen((open) => !open)}
                >
                  <span aria-hidden="true">{initials}</span>
                </button>
                <AnimatePresence>
                  {customerUserMenuOpen && (
                    <motion.div
                      className="customer-user-menu-panel"
                      id="customer-account-menu"
                      role="region"
                      aria-label="Account options"
                      initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reducedMotion ? undefined : { opacity: 0, y: 6 }}
                      transition={{ duration: reducedMotion ? 0 : 0.2 }}
                    >
                      <div className="customer-user-menu-identity">
                        <strong>{displayName}</strong>
                        <span>{email}</span>
                      </div>
                      <MotionPreferenceSelect
                        id="customer-topbar-motion-mode"
                        compact
                      />
                      <button type="button" onClick={() => selectCustomerTab("profile")}>
                        <UserRound /> Profile
                      </button>
                      <button type="button" onClick={() => selectCustomerTab("settings")}>
                        <Settings /> Settings
                      </button>
                      <Link href="/settings/security" onClick={() => setCustomerUserMenuOpen(false)}>
                        <LockKeyhole /> Security
                      </Link>
                      <button
                        type="button"
                        disabled={loggingOut}
                        onClick={() => void handleLogout(false)}
                      >
                        {loggingOut ? <Loader2 /> : <LogOut />} Sign out
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </header>
          <main>{children}</main>
        </div>
        <nav className="customer-mobile-tabbar" aria-label="Customer quick navigation">
          {[
            { tab: "dashboard", label: "Home", icon: LayoutDashboard },
            { tab: "orders", label: "Orders", icon: Package },
            { tab: "new-order", label: "New order", icon: ShoppingBag },
          ].map(({ tab, label, icon: Icon }) => (
            <button
              type="button"
              key={tab}
              aria-current={
                pathname === "/customer" && activeCustomerTab === tab
                  ? "page"
                  : undefined
              }
              className={
                pathname === "/customer" && activeCustomerTab === tab
                  ? "is-active"
                  : ""
              }
              onClick={() => selectCustomerTab(tab as CustomerWorkspaceTab)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            className={
              mobileMoreOpen || pathname.startsWith("/customer/messages")
                ? "is-active"
                : ""
            }
            aria-expanded={mobileMoreOpen}
            aria-controls="customer-more-sheet"
            onClick={() => setMobileMoreOpen(true)}
          >
            <Menu aria-hidden="true" />
            <span>More</span>
          </button>
        </nav>
        {mobileMoreOpen && (
          <CustomerMoreSheet
            aal={aal}
            pauseAnimations={pauseAnimations}
            onClose={() => setMobileMoreOpen(false)}
            onOpenCommandPalette={openCustomerCommandPalette}
            onSelectTab={selectCustomerTab}
            onToggleMotion={() => setPauseAnimations(!pauseAnimations)}
          />
        )}
        {customerCommandPaletteOpen && (
          <CustomerCommandPalette
            onClose={() => setCustomerCommandPaletteOpen(false)}
            onSelectTab={selectCustomerTab}
          />
        )}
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
            {aal === "aal2" ? "Enhanced security" : "Standard security"}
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
    <div className={`nexora-grid-bg min-h-screen ${portal === "SUPER_ADMIN" ? "admin-portal-shell" : ""}`}>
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
              Black Market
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
                  Black Market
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

      <div className={`min-h-screen lg:pl-72 ${portal === "SUPER_ADMIN" ? "admin-portal-layout" : ""}`}>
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
                  Black Market <span className="px-1 text-slate-700">/</span>{" "}
                  {config.badge}
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-slate-100">
                  {portalTitle}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2 sm:gap-3">
              <ThemeToggle />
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

        <main className={`mx-auto w-full max-w-[1500px] px-4 py-7 sm:px-7 sm:py-9 lg:px-10 ${portal === "SUPER_ADMIN" ? "admin-portal-content" : ""}`}>
          {children}
        </main>
      </div>
    </div>
  );
}
