"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { usePathname } from "next/navigation";
import { Check, Clock, Moon, Sun } from "lucide-react";
import {
  applyTheme,
  isThemeEnabledForPath,
  NIGHT_END,
  NIGHT_START,
  setManualTheme,
  setThemeMode,
  type ThemeMode,
} from "@/lib/theme";
import { useIsDark, useThemeMode } from "@/lib/use-is-dark";
import { cn } from "@/lib/utils";

export default function HourTheme() {
  const dark = useIsDark();
  const pathname = usePathname();

  useEffect(() => {
    applyTheme(dark, pathname);
  }, [dark, pathname]);

  return null;
}

const hourLabel = (h: number) => `${h % 12 || 12}${h < 12 ? "am" : "pm"}`;

const MODE_OPTIONS: { value: ThemeMode; label: string; hint?: string; Icon: typeof Sun }[] = [
  {
    value: "auto",
    label: "Según la hora",
    hint: `Claro de ${hourLabel(NIGHT_END)} a ${hourLabel(NIGHT_START)}`,
    Icon: Clock,
  },
  { value: "light", label: "Siempre claro", Icon: Sun },
  { value: "dark", label: "Siempre oscuro", Icon: Moon },
];

interface ThemeToggleProps {
  /** Clases del botón (cada barra tiene su estilo). */
  className?: string;
  /** "landing": colores de la página pública; "app": los del sistema. */
  variant?: "app" | "landing";
}

/**
 * Botón del tema: abre un menú para elegir "Según la hora", "Siempre claro" o
 * "Siempre oscuro" (y, en automático, cambiar solo por ahora). Se usa en la
 * página pública y en el encabezado del sistema.
 *
 * Es un menú propio, como el de accesibilidad, y no el desplegable de Radix:
 * en celular el panel va fijo de lado a lado justo bajo el botón, así no se sale
 * de la pantalla aunque el botón quede en medio de la barra, y se abre con un
 * toque normal (click), sin depender de eventos de puntero.
 */
export function ThemeToggle({ className, variant = "app" }: ThemeToggleProps) {
  const dark = useIsDark();
  const mode = useThemeMode();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [panelTop, setPanelTop] = useState(64);
  const menuId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const close = (focusButton = false) => {
    setOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = buttonRef.current?.getBoundingClientRect();
      if (r) setPanelTop(Math.round(r.bottom) + 8);
    };
    place();
    // Enfocar la opción elegida para poder moverse con las flechas.
    const items = menuRef.current?.querySelectorAll<HTMLElement>("[role^='menuitem']");
    const checked = menuRef.current?.querySelector<HTMLElement>("[aria-checked='true']");
    (checked ?? items?.[0])?.focus();

    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!isThemeEnabledForPath(pathname)) return null;

  const choose = (value: ThemeMode) => {
    setThemeMode(value);
    close(true);
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End") return;
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? []);
    if (items.length === 0) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next =
      e.key === "Home" ? 0
      : e.key === "End" ? items.length - 1
      : e.key === "ArrowDown" ? (i + 1) % items.length
      : (i - 1 + items.length) % items.length;
    items[next].focus();
  };

  // En la página pública los colores van a mano (allí no aplica el remapeo
  // oscuro del sistema); en el sistema, bg-white/gray se pintan solos en oscuro.
  const landingDark = variant === "landing" && dark;
  const panelColors =
    variant === "landing"
      ? landingDark
        ? "border-white/10 bg-slate-900 text-white"
        : "border-gray-200 bg-white text-gray-900"
      : "border-gray-200 bg-white text-gray-900";
  const itemHover = landingDark ? "hover:bg-white/10 focus:bg-white/10" : "hover:bg-gray-100 focus:bg-gray-100";
  const muted = landingDark ? "text-white/70" : "text-gray-600";
  const selected = landingDark ? "bg-white/10" : "bg-gray-100";

  const ButtonIcon = dark ? Moon : Sun;
  const buttonIconColor = variant === "landing" ? (dark ? "text-amber-500" : "text-gray-700") : "";

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Tema de la pantalla: claro u oscuro"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="Tema de la pantalla"
        style={{ touchAction: "manipulation" }}
        className={
          className ??
          "inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        }
      >
        <ButtonIcon className={cn("h-5 w-5", buttonIconColor)} aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="Tema de la pantalla"
          onKeyDown={onMenuKeyDown}
          style={{ "--theme-top": `${panelTop}px` } as CSSProperties}
          className={cn(
            "fixed inset-x-3 top-[var(--theme-top)] z-[80] rounded-xl border p-2 text-left shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-72",
            panelColors
          )}
        >
          <p className="px-2 pb-1 pt-1 text-sm font-bold">Tema de la pantalla</p>
          {MODE_OPTIONS.map(({ value, label, hint, Icon }) => {
            const isChecked = mode === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={isChecked}
                onClick={() => choose(value)}
                className={cn(
                  "flex min-h-[48px] w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm outline-none transition-colors",
                  itemHover,
                  isChecked && selected
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{label}</span>
                  {hint && <span className={cn("block text-xs", muted)}>{hint}</span>}
                </span>
                {isChecked && <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />}
              </button>
            );
          })}
          {mode === "auto" && (
            <>
              <div className={cn("my-1 border-t", landingDark ? "border-white/10" : "border-gray-100")} />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setManualTheme(!dark);
                  close(true);
                }}
                className={cn(
                  "flex min-h-[44px] w-full cursor-pointer items-center rounded-lg px-2 py-2 text-left text-sm outline-none transition-colors",
                  itemHover,
                  muted
                )}
              >
                {dark ? "Pasar a claro" : "Pasar a oscuro"} solo por ahora
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
