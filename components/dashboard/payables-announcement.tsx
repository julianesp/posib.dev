"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { Camera, HandCoins, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSelectedTenantId, getUserProfile } from "@/lib/cloudflare-api";

// Novedad: Cuentas por pagar + factura de proveedor por foto (2026-12-08).
const ANNOUNCEMENT_ID = "cuentas-por-pagar-2026-12";
const LAUNCH = new Date("2026-12-08T00:00:00-05:00");
// Pasada esta fecha ya no es novedad.
const ANNOUNCEMENT_ENDS = new Date("2027-01-31T23:59:59-05:00");
const PAGE = "/dashboard/payables";

const seenKey = (tenant: string) => `posib:anuncio:${ANNOUNCEMENT_ID}:${tenant}`;

function wasSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}
function markSeen(key: string) {
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* sin almacenamiento: el aviso puede volver a salir, no es grave */
  }
}

// Otro modal abierto (anuncio de interfaz, informe mensual, presentación…): esperar.
const otherModalOpen = () =>
  !!document.querySelector(
    '[data-blocking-modal]:not([data-payables-announcement]), [role="dialog"][data-state="open"], .swal2-container'
  );

/**
 * Avisa a los dueños que posib ya maneja cuentas por pagar (y facturas de
 * proveedor por foto). Un solo botón lleva a la página; con el color que eligió
 * el tendero (tokens brand). Sale una vez por tienda y dispositivo; no sale a
 * tiendas creadas después del lanzamiento ni a quien ya abrió la página.
 */
export function PayablesAnnouncement() {
  const router = useRouter();
  const pathname = usePathname();
  const { getToken } = useAuth();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const key = seenKey(getSelectedTenantId() || "propia");

  // Si entra a la página por su cuenta, ya conoce la novedad.
  useEffect(() => {
    if (pathname?.startsWith(PAGE)) markSeen(key);
  }, [pathname, key]);

  useEffect(() => {
    if (Date.now() > ANNOUNCEMENT_ENDS.getTime() || wasSeen(key)) return;
    let cancelled = false;
    let observer: MutationObserver | null = null;
    let timer: number | undefined;

    const show = () => {
      if (cancelled || wasSeen(key)) return;
      if (!otherModalOpen()) {
        setOpen(true);
        return;
      }
      observer = new MutationObserver(() => {
        if (!otherModalOpen()) {
          observer?.disconnect();
          // Pausa corta para no encadenar un aviso pegado al otro.
          timer = window.setTimeout(() => {
            if (!cancelled && !wasSeen(key) && !otherModalOpen()) setOpen(true);
          }, 800);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    };

    (async () => {
      try {
        // Tienda nueva (creada después del lanzamiento): no es novedad para ella.
        const profile = await getUserProfile(getToken);
        const created = profile?.created_at ? new Date(profile.created_at).getTime() : NaN;
        if (Number.isFinite(created) && created >= LAUNCH.getTime()) {
          markSeen(key);
          return;
        }
      } catch {
        // Si no se pudo leer el perfil, igual se muestra el aviso.
      }
      // Después de la carga inicial y de los otros avisos del panel.
      timer = window.setTimeout(show, 2500);
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.clearTimeout(timer);
    };
  }, [getToken, key]);

  const close = () => {
    markSeen(key);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    buttonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
        aria-labelledby="anuncio-por-pagar-titulo"
        data-blocking-modal
        data-payables-announcement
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
            <HandCoins className="h-6 w-6" />
          </div>
          <p className="mt-4 text-xs font-medium text-brand">Novedad en posib</p>
          <h2 id="anuncio-por-pagar-titulo" className="mt-1 pr-8 text-2xl font-semibold text-gray-900">
            Lo que le debes a tus proveedores
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            Anota las compras que te fían, paga en abonos y mira qué se vence esta semana.
          </p>
          <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-gray-800">
            <Camera className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <span>
              Tómale foto a la factura del proveedor: los productos se suman solos a tu inventario.
            </span>
          </p>

          <Button
            ref={buttonRef}
            className="mt-6 h-12 w-full text-base"
            onClick={() => {
              close();
              router.push(PAGE);
            }}
          >
            Ver Por pagar
          </Button>
        </div>
      </div>
    </div>
  );
}
