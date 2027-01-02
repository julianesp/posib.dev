"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { MessageCircle, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getWhatsAppInterest, saveWhatsAppInterest, type WhatsAppInterest } from "@/lib/cloudflare-api";

// El precio del texto es la tarifa «Utility» de Meta para Colombia desde el
// 2027-01-01 ($7,3638 COP). Pasada esta fecha hay que revisarla antes de mostrarla.
const ENDS = new Date("2027-03-31T23:59:59-05:00");

// Otro modal abierto (informe mensual, cobro, otra novedad…): esperar.
const otherModalOpen = () =>
  !!document.querySelector(
    '[data-blocking-modal], [role="dialog"][data-state="open"], [role="dialog"][aria-modal="true"], .swal2-container'
  );

/**
 * Pregunta a los dueños si quieren recordatorios automáticos de fiado por
 * WhatsApp, sabiendo que Meta se los cobra a ellos. Solo guarda la respuesta: no
 * activa ni cobra nada. La respuesta va en el servidor, así que sale una vez por
 * tienda y no una por equipo.
 */
export function WhatsAppInterestModal() {
  const { getToken } = useAuth();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (Date.now() > ENDS.getTime()) return;
    let cancelled = false;
    let timer: number | undefined;
    getWhatsAppInterest(getToken)
      .then(({ answer }) => {
        if (cancelled || answer) return;
        // Tres revisiones seguidas sin otro modal: sale de último y no se encima.
        let clear = 0;
        timer = window.setInterval(() => {
          clear = otherModalOpen() ? 0 : clear + 1;
          if (clear < 3) return;
          window.clearInterval(timer);
          setOpen(true);
        }, 1700);
      })
      .catch(() => {
        /* sin respuesta del servidor no se pregunta; será en la próxima entrada */
      });
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [getToken]);

  const close = () => {
    setOpen(false);
    saveWhatsAppInterest("closed", getToken).catch(() => {});
  };

  const reply = async (answer: WhatsAppInterest) => {
    setSaving(true);
    try {
      await saveWhatsAppInterest(answer, getToken);
      setOpen(false);
      if (answer === "yes") {
        toast.success("¡Listo! Te avisamos cuando puedas activarlo. Todavía no se te cobra nada.");
      }
    } catch {
      toast.error("No se pudo guardar tu respuesta. Intenta de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  // Tocar el fondo no cierra: es una pregunta y sale una sola vez.
  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center modal-backdrop p-4"
      style={{ pointerEvents: "auto" }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="whatsapp-interes-titulo"
        data-blocking-modal
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl outline-none"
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
            <MessageCircle className="h-6 w-6" />
          </div>
          <h2 id="whatsapp-interes-titulo" className="mt-4 pr-8 text-2xl font-semibold text-gray-900">
            ¿Quieres que WhatsApp les recuerde a tus clientes lo que te deben?
          </h2>
          <div className="mt-3 space-y-3 text-sm leading-relaxed text-gray-700">
            <p>
              El recordatorio sale solo, desde el número de tu tienda: 3 días antes del plazo, el día que
              vence y una vez por semana si no han pagado.
            </p>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 text-gray-900">
              <p className="font-semibold">Este servicio tiene costo</p>
              <p className="mt-1">
                Lo cobra Meta, la empresa dueña de WhatsApp, directo a tu tarjeta. Posib no lo cobra ni gana
                nada. Hoy cuesta unos $7,4 por recordatorio: 200 al mes serían unos $1.500, más impuestos si
                aplican. Meta puede cambiar el precio.
              </p>
            </div>
            <p>Necesitas WhatsApp Business, una cuenta de Facebook y una tarjeta.</p>
            <p>
              Si prefieres no pagar, en <strong>Deudores</strong> puedes seguir enviándolos tú mismo, gratis.
            </p>
          </div>

          <div className="mt-6 grid gap-2 sm:grid-cols-2">
            <Button variant="outline" className="h-12 text-base" disabled={saving} onClick={() => reply("no")}>
              No, gracias
            </Button>
            <Button className="h-12 text-base" disabled={saving} onClick={() => reply("yes")}>
              Me interesa
            </Button>
          </div>
          <p className="mt-3 text-center text-xs text-gray-500">
            Responder no activa ni cobra nada. Solo queremos saber si te sirve.
          </p>
        </div>
      </div>
    </div>
  );
}
