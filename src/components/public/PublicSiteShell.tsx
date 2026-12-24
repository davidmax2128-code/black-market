"use client";

import {
  ChevronDown,
  Menu,
  Moon,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Dialog } from "@/components/ui/Dialog";
import { ContactSupportDialog } from "@/components/public/ContactSupportDialog";
import styles from "./PublicSite.module.css";

export interface PublicServiceLink {
  name: string;
  slug: string;
}

const OpenSupportContext = createContext<((subject?: string) => void) | null>(null);

export function useOpenPublicSupport() {
  const openSupport = useContext(OpenSupportContext);
  if (!openSupport) {
    throw new Error("useOpenPublicSupport must be used inside PublicSiteShell.");
  }
  return openSupport;
}

export function PublicSiteShell({
  children,
  services = [],
}: {
  children: ReactNode;
  services?: PublicServiceLink[];
}) {
  const [servicesOpen, setServicesOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [cookieSettingsOpen, setCookieSettingsOpen] = useState(false);
  const [supportSubject, setSupportSubject] = useState("");
  const [lightTheme, setLightTheme] = useState(false);
  const servicesButtonRef = useRef<HTMLButtonElement>(null);
  const servicesMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setLightTheme(document.documentElement.dataset.theme === "light");
  }, []);

  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (servicesOpen) {
        setServicesOpen(false);
        servicesButtonRef.current?.focus();
      }
      if (mobileNavOpen) {
        setMobileNavOpen(false);
        mobileMenuButtonRef.current?.focus();
      }
    }

    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [mobileNavOpen, servicesOpen]);

  useEffect(() => {
    if (!servicesOpen) return;

    function closeOnOutsideClick(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        !servicesMenuRef.current?.contains(target) &&
        !servicesButtonRef.current?.contains(target)
      ) {
        setServicesOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [servicesOpen]);

  function toggleTheme() {
    const nextTheme = lightTheme ? "dark" : "light";
    document.documentElement.dataset.theme = nextTheme;
    setLightTheme(nextTheme === "light");
  }

  function closeMenus() {
    setServicesOpen(false);
    setMobileNavOpen(false);
  }

  function openSupport(subject = "") {
    setSupportSubject(subject);
    setSupportOpen(true);
  }

  return (
    <OpenSupportContext.Provider value={openSupport}>
      <div className={styles.site}>
        <a className={styles.skipLink} href="#main-content">
          Skip to content
        </a>
        <header className={styles.header}>
          <div className={`${styles.wrap} ${styles.bar}`}>
            <Link
              href="/"
              className={styles.brand}
              aria-label="Black Market home"
              onClick={closeMenus}
            >
              <Image
                src="/assets/mark.svg"
                alt=""
                width={42}
                height={36}
                priority
              />
              <span>Black Market</span>
            </Link>

            <nav
              id="primary-navigation"
              aria-label="Main"
              className={`${styles.primaryNav} ${mobileNavOpen ? styles.primaryNavOpen : ""}`}
            >
              <div className={styles.serviceMenu}>
                <button
                  ref={servicesButtonRef}
                  type="button"
                  className={styles.navLink}
                  aria-haspopup="true"
                  aria-expanded={servicesOpen}
                  aria-controls="services-menu"
                  onClick={() => setServicesOpen((open) => !open)}
                >
                  Services <ChevronDown aria-hidden="true" />
                </button>
                {servicesOpen && (
                  <div
                    ref={servicesMenuRef}
                    id="services-menu"
                    className={styles.servicesPopover}
                    role="menu"
                  >
                    {services.map((service) => (
                      <Link
                        key={service.slug}
                        href={`/services/${service.slug}`}
                        className={styles.serviceItem}
                        role="menuitem"
                        onClick={closeMenus}
                      >
                        {service.name}
                      </Link>
                    ))}
                    <Link
                      href="/services"
                      className={styles.serviceItem}
                      role="menuitem"
                      onClick={closeMenus}
                    >
                      All services
                    </Link>
                  </div>
                )}
              </div>
              <Link className={styles.navLink} href="/#pricing" onClick={closeMenus}>
                Pricing
              </Link>
              <Link className={styles.navLink} href="/#how" onClick={closeMenus}>
                How it works
              </Link>
              <Link className={styles.navLink} href="/#faq" onClick={closeMenus}>
                FAQ
              </Link>
              <button
                type="button"
                className={styles.navLink}
                onClick={() => {
                  closeMenus();
                  openSupport();
                }}
              >
                Support
              </button>
            </nav>

            <div className={styles.tools}>
              <button
                type="button"
                className={styles.square}
                aria-label={`Use ${lightTheme ? "dark" : "light"} theme`}
                aria-pressed={lightTheme}
                title={`Use ${lightTheme ? "dark" : "light"} theme`}
                onClick={toggleTheme}
              >
                {lightTheme ? (
                  <Moon aria-hidden="true" />
                ) : (
                  <Sun aria-hidden="true" />
                )}
              </button>
              <Link className={styles.signIn} href="/customer/login">
                <span>Sign in</span>
                <UserRound aria-hidden="true" />
              </Link>
              <button
                ref={mobileMenuButtonRef}
                type="button"
                className={`${styles.square} ${styles.mobileMenu}`}
                aria-label={mobileNavOpen ? "Close menu" : "Open menu"}
                aria-expanded={mobileNavOpen}
                aria-controls="primary-navigation"
                onClick={() => setMobileNavOpen((open) => !open)}
              >
                {mobileNavOpen ? (
                  <X aria-hidden="true" />
                ) : (
                  <Menu aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </header>

        <div id="main-content">{children}</div>

        <footer className={styles.footer}>
          <div className={styles.wrap}>
            <div className={styles.footerRow}>
              <Link href="/" className={styles.brand} aria-label="Black Market home">
                <Image src="/assets/mark.svg" alt="" width={36} height={31} />
                <span>Black Market</span>
              </Link>
              <nav className={styles.footerLinks} aria-label="Footer">
                <button
                  type="button"
                  onClick={() => openSupport("Question about Terms of Service")}
                >
                  Terms
                </button>
                <button
                  type="button"
                  onClick={() => openSupport("Question about Privacy")}
                >
                  Privacy
                </button>
                <button
                  type="button"
                  onClick={() => openSupport("Question about Refunds")}
                >
                  Refunds
                </button>
                <button
                  type="button"
                  onClick={() => setCookieSettingsOpen(true)}
                >
                  Cookie settings
                </button>
                <button type="button" onClick={() => openSupport()}>
                  Support
                </button>
              </nav>
            </div>
            <div className={`${styles.footerRow} ${styles.footerMeta}`}>
              <p>&copy; {new Date().getFullYear()} Black Market Digital Studio.</p>
              <p>Digital services, thoughtfully built.</p>
            </div>
          </div>
        </footer>

        <ContactSupportDialog
          open={supportOpen}
          subject={supportSubject}
          onClose={() => setSupportOpen(false)}
        />
        <Dialog
          open={cookieSettingsOpen}
          onClose={() => setCookieSettingsOpen(false)}
          title="Cookie settings"
          className={styles.dialog}
          overlayClassName={styles.dialogOverlay}
        >
          <div className={styles.dialogContent}>
            <p>
              Essential cookies support secure sign-in and keep your session
              working. They are always on while using the customer portal.
            </p>
            <div className={styles.cookieStatus}>
              <span>Essential cookies</span>
              <strong>Always active</strong>
            </div>
            <p>
              This site does not currently use analytics or advertising
              cookies, so there are no optional cookies to enable or disable.
            </p>
          </div>
        </Dialog>
      </div>
    </OpenSupportContext.Provider>
  );
}
