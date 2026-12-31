"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SOUNDS_OFF, anySoundOn, getSaleSounds, setSaleSounds } from "@/lib/sale-sounds";

// Novedad: la voz y los sonidos al vender se pueden apagar (2026-12-31).
// Una vez por equipo (no por tienda), porque la preferencia también es por equipo.
export const SOUNDS_ANNOUNCEMENT_KEY = "posib:anuncio:sonidos-al-vender-2026-12";
// Pasada esta fecha ya no es novedad.
const ANNOUNCEMENT_ENDS = new Date("2027-02-28T23:59:59-05:00");

function wasSeen(): boolean {
  try {
    return localStorage.getItem(SOUNDS_ANNOUNCEMENT_KEY) === "1";
  } catch {
    return false;
  }
}
function markSeen() {
  try {
    localStorage.setItem(SOUNDS_ANNOUNCEMENT_KEY, "1");
  } catch {
    /* sin almacenamiento: el aviso puede volver a salir, no es grave */
  }
}

// Otro modal abierto (informe mensual, cobro, presentación…): esperar.
const otherModalOpen = () =>
  !!document.querySelector(
    '[data-blocking-modal], [role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"], .swal2-container'
  );

/**
 * Avisa, al cargar cualquier página del sistema, que los sonidos al vender son
 * opcionales. Se apagan desde el propio aviso: también lo ven los empleados, que
 * pueden no tener acceso a Configuración. No sale si ya están todos apagados.
 */
export function SaleSoundsAnnouncement() {
  const [open, setOpen] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (Date.now() > ANNOUNCEMENT_ENDS.getTime() || wasSeen()) return;
    // Dos revisiones seguidas sin otro modal: así no se encima ni sale pegado
    // al que se acaba de cerrar.
    let clear = 0;
    const timer = window.setInterval(() => {
      clear = otherModalOpen() ? 0 : clear + 1;
      if (clear < 2) return;
      window.clearInterval(timer);
      if (!wasSeen() && anySoundOn(getSaleSounds())) setOpen(true);
    }, 1700);
    return () => window.clearInterval(timer);
  }, []);

  const close = () => {
    markSeen();
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    keepRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center modal-backdrop p-4"
      style={{ pointerEvents: "auto" }}
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="anuncio-sonidos-titulo"
        data-blocking-modal
        className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-2 bg-brand" aria-hidden="true" />
        <button
          type="button"
          onClick={close}
          aria-label="Cerrar"
          className="absolute right-3 top-4 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="px-6 pb-6 pt-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-light text-brand">
            <Volume2 className="h-6 w-6" />
          </div>
          <p className="mt-4 text-xs font-medium text-brand">Novedad en posib</p>
          <h2 id="anuncio-sonidos-titulo" className="mt-1 pr-8 text-2xl font-semibold text-gray-900">
            ¿Quieres voz y sonidos al vender?
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            La voz que te ayuda a dar las vueltas y los pitidos ahora son opcionales. Si no los usas
            en tu tienda, apágalos en este equipo.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-gray-800">
            Puedes cambiarlo cuando quieras en <strong>Configuración → Voz y sonidos al vender</strong>.
          </p>

          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <Button
              variant="outline"
              className="h-12 text-base"
              onClick={() => {
                setSaleSounds(SOUNDS_OFF);
                close();
                toast.success("Voz y sonidos apagados en este equipo");
              }}
            >
              <VolumeX className="mr-2 h-5 w-5" aria-hidden="true" />
              Apagarlos
            </Button>
            <Button ref={keepRef} className="h-12 text-base" onClick={close}>
              Dejarlos así
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
