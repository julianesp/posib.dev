"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import PosibLogo from "@/components/brand/posib-logo";
import { ThemeToggle } from "@/components/HourTheme";
import { AccessibilityMenu } from "@/components/a11y/AccessibilityMenu";
import { useIsDark } from "@/lib/use-is-dark";
import { cn } from "@/lib/utils";
import styles from "./NavbarRueda.module.scss";

// Páginas y secciones principales; "Entrar" y "Crear cuenta" van aparte, como
// botones. Rutas absolutas ("/#faq") para que sirvan también fuera del inicio.
const sectionLinks = [
  { href: "/#como-funciona", label: "Cómo se usa" },
  { href: "/tienda-online", label: "Tienda online" },
  // Oculto por ahora (dic 2026):
  // { href: "/facturacion-electronica", label: "Facturación electrónica" },
  { href: "/precios", label: "Precios" },
  { href: "/#faq", label: "Preguntas frecuentes" },
];

// Celular: por debajo de md (768 px) el menú es un panel que entra desde la
// derecha; en tableta y computador sigue siendo la lista bajo el botón.
const MOBILE_QUERY = "(max-width: 767px)";

function subscribeMobile(onChange: () => void) {
  const mq = window.matchMedia?.(MOBILE_QUERY);
  mq?.addEventListener("change", onChange);
  return () => mq?.removeEventListener("change", onChange);
}

function useIsMobile() {
  return useSyncExternalStore(
    subscribeMobile,
    () => window.matchMedia?.(MOBILE_QUERY).matches ?? false,
    () => false,
  );
}

const noopSubscribe = () => () => {};
/** true solo en el navegador (el panel del celular va en un portal a <body>). */
function useIsClient() {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Barra superior de la landing. El menú es una hamburguesa: en computador
 * despliega las opciones en una lista debajo del botón; en celular abre un
 * panel con fondo desenfocado que entra desde la derecha, y los enlaces
 * aparecen uno tras otro. Se cierra al elegir una opción, con Esc o tocando
 * fuera.
 */
export default function NavbarRueda() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const dark = useIsDark();
  const isMobile = useIsMobile();
  const isClient = useIsClient();
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const mobileMenu = isClient && isMobile;

  const close = () => setIsMenuOpen(false);
  const closeAndFocusButton = () => {
    setIsMenuOpen(false);
    buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!isMenuOpen) return;
    const onPointer = (e: PointerEvent) => {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setIsMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
        buttonRef.current?.focus();
        return;
      }
      // En el panel del celular el foco no sale del menú mientras está abierto.
      if (e.key === "Tab" && mobileMenu && menuRef.current) {
        const items = Array.from(menuRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = document.activeElement;
        if (e.shiftKey && (active === first || !menuRef.current.contains(active))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (active === last || !menuRef.current.contains(active))) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [isMenuOpen, mobileMenu]);

  // Celular: al abrir, el foco pasa al botón de cerrar y la página de atrás no
  // se desplaza mientras el panel está abierto.
  useEffect(() => {
    if (!isMenuOpen || !mobileMenu) return;
    closeButtonRef.current?.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [isMenuOpen, mobileMenu]);

  // Si se pasa de celular a computador con el menú abierto, se cierra.
  useEffect(() => {
    if (!mobileMenu) return;
    return () => setIsMenuOpen(false);
  }, [mobileMenu]);

  return (
    <nav className={`top-0 z-50 ${styles.navbar}`}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex items-center justify-center h-16">
          {/* Logo a la izquierda: solo al cargar la página se arma la "p"
              (palo, aro, punto), dice "Sibundoy" y a los 3 s cambia a
              "osib.dev", que completa "posib.dev". */}
          <div className="absolute left-0 z-[70]">
            <Link href="/" aria-label="posib.dev — inicio" className={styles.logoLink}>
              <PosibLogo size={36} joined />
            </Link>
          </div>

          {/* Botones a la derecha: tema + hamburguesa */}
          <div className="absolute right-0 z-[70] flex items-center gap-2">
            {/* Accesibilidad: letra, contraste, leer en voz alta */}
            <AccessibilityMenu className="p-2 bg-white rounded-full text-gray-700 hover:bg-gray-100 transition-colors duration-200 shadow-md border-2 border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand" />

            {/* Tema: abre un menú con "Según la hora", "Siempre claro" y
                "Siempre oscuro" (antes solo alternaba, sin dejar elegir). */}
            <ThemeToggle
              variant="landing"
              className="p-2 bg-white rounded-full hover:bg-gray-100 transition-colors duration-200 shadow-md border-2 border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            />

            {/* Botón hamburguesa */}
            <button
              ref={buttonRef}
              type="button"
              onClick={() => setIsMenuOpen((v) => !v)}
              aria-label={isMenuOpen ? "Cerrar menú" : "Abrir menú"}
              aria-expanded={isMenuOpen}
              aria-controls="menu-principal"
              style={{ touchAction: "manipulation" }}
              className="relative p-2 bg-white rounded-full hover:bg-gray-100 transition-colors duration-200 shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 border-2 border-gray-300"
            >
              <svg
                className="h-6 w-6 text-gray-800 duration-500 transition-transform"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                {isMenuOpen ? (
                  <path d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>

            {/* Computador y tableta: lista desplegable debajo de la hamburguesa */}
            {!mobileMenu && (
            <div
              ref={menuRef}
              id="menu-principal"
              hidden={!isMenuOpen}
              className={cn(
                "absolute right-0 top-full mt-3 w-64 overflow-hidden rounded-2xl border p-2 shadow-xl",
                dark ? "border-white/10 bg-slate-900" : "border-gray-200 bg-white"
              )}
            >
              <ul className="py-1">
                {sectionLinks.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      onClick={close}
                      className={cn(
                        "flex h-11 items-center rounded-lg px-3 text-sm font-medium transition-colors",
                        dark ? "text-white hover:bg-white/10" : "text-gray-800 hover:bg-gray-100"
                      )}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
              <div className={cn("grid gap-2 border-t p-2 pt-3", dark ? "border-white/10" : "border-gray-100")}>
                <Link
                  href="/sign-up"
                  onClick={close}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-lg bg-brand text-sm font-semibold text-white hover:bg-brand-hover"
                >
                  Crear cuenta gratis
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/sign-in"
                  onClick={close}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-lg border text-sm font-medium transition-colors",
                    dark ? "border-white/20 text-white hover:bg-white/10" : "border-gray-300 text-gray-800 hover:bg-gray-50"
                  )}
                >
                  Entrar
                </Link>
              </div>
            </div>
            )}
          </div>
        </div>
      </div>

      {/* Celular: panel desde la derecha. Siempre montado para que también se
          vea la animación al cerrar; cerrado queda inerte y oculto. */}
      {mobileMenu &&
        createPortal(
          <div
            className={styles.drawer}
            data-state={isMenuOpen ? "open" : "closed"}
            data-theme-tone={dark ? "dark" : "light"}
            aria-hidden={!isMenuOpen}
            inert={!isMenuOpen}
          >
            <div className={styles.drawerOverlay} onClick={close} />
            <div
              ref={menuRef}
              id="menu-principal"
              role="dialog"
              aria-modal="true"
              aria-label="Menú principal"
              className={cn(styles.drawerPanel, dark ? "text-white" : "text-gray-900")}
            >
              {/* El desenfoque va en una capa detrás del contenido (igual que en
                  la barra): con backdrop-filter en el propio panel algunos
                  celulares dejan de recibir los toques en los enlaces. */}
              <div className={styles.drawerGlass} aria-hidden="true" />

              <div className="flex h-16 items-center justify-between pl-6 pr-4">
                <span className={cn("text-xs font-semibold uppercase tracking-widest", dark ? "text-white/60" : "text-gray-500")}>
                  Menú
                </span>
                <button
                  ref={closeButtonRef}
                  type="button"
                  onClick={closeAndFocusButton}
                  aria-label="Cerrar menú"
                  className={cn(
                    "flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                    dark ? "border-white/20 bg-white/10 hover:bg-white/20" : "border-gray-300 bg-white/80 hover:bg-white"
                  )}
                >
                  <svg className="h-6 w-6" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                    <path d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <ul className="flex-1 overflow-y-auto px-3 pt-2">
                {sectionLinks.map((link, i) => (
                  <li key={link.href} className={styles.drawerItem} style={{ "--i": i } as CSSProperties}>
                    <Link
                      href={link.href}
                      onClick={close}
                      className={cn(
                        "flex h-12 items-center rounded-xl px-3 text-base font-medium transition-colors",
                        dark ? "hover:bg-white/10 active:bg-white/15" : "hover:bg-black/5 active:bg-black/10"
                      )}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>

              <div className={cn("grid gap-2 border-t px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4", dark ? "border-white/10" : "border-black/10")}>
                <div className={styles.drawerItem} style={{ "--i": sectionLinks.length } as CSSProperties}>
                  <Link
                    href="/sign-up"
                    onClick={close}
                    className="flex h-12 items-center justify-center gap-1.5 rounded-xl bg-brand text-base font-semibold text-white hover:bg-brand-hover"
                  >
                    Crear cuenta gratis
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
                <div className={styles.drawerItem} style={{ "--i": sectionLinks.length + 1 } as CSSProperties}>
                  <Link
                    href="/sign-in"
                    onClick={close}
                    className={cn(
                      "flex h-12 items-center justify-center rounded-xl border text-base font-medium transition-colors",
                      dark ? "border-white/20 hover:bg-white/10" : "border-gray-300 bg-white/50 hover:bg-white/80"
                    )}
                  >
                    Entrar
                  </Link>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </nav>
  );
}
