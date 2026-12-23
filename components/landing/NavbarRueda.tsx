"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Moon, Sun } from "lucide-react";
import PosibLogo from "@/components/brand/posib-logo";
import { setManualTheme } from "@/lib/theme";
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
  { href: "/descargar", label: "Descargar posib" },
];

/**
 * Barra superior de la landing. El menú es una hamburguesa que despliega las
 * opciones en una lista debajo del botón (antes era una "rueda" que había que
 * girar; poco práctica). Se cierra al elegir una opción, con Esc o tocando fuera.
 */
export default function NavbarRueda() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const dark = useIsDark();
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const toggleTheme = () => setManualTheme(!dark);
  const close = () => setIsMenuOpen(false);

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
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [isMenuOpen]);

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
            {/* Accesibilidad: letra, contraste, leer en voz alta. En el celular
                va dentro del menú desplegable para no llenar la barra. */}
            <div className="hidden sm:block">
              <AccessibilityMenu className="p-2 bg-white rounded-full text-gray-700 hover:bg-gray-100 transition-colors duration-200 shadow-md border-2 border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
            </div>

            {/* Botón alternar tema */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
              style={{ touchAction: "manipulation" }}
              className="p-2 bg-white rounded-full hover:bg-gray-100 transition-colors duration-200 shadow-md border-2 border-gray-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {dark
                ? <Sun className="h-5 w-5 text-amber-500" />
                : <Moon className="h-5 w-5 text-gray-700" />
              }
            </button>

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

            {/* Lista desplegable debajo de la hamburguesa */}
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
              {/* Accesibilidad en el celular (en computador está en la barra) */}
              <div className={cn("border-t py-1 sm:hidden", dark ? "border-white/10" : "border-gray-100")}>
                <AccessibilityMenu
                  label="Accesibilidad"
                  className={cn(
                    "flex h-11 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors",
                    dark ? "text-white hover:bg-white/10" : "text-gray-800 hover:bg-gray-100"
                  )}
                />
              </div>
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
          </div>
        </div>
      </div>
    </nav>
  );
}
