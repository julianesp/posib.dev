"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { Gift, MessageCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSelectedTenantId, getUserProfile } from "@/lib/cloudflare-api";
import { REFERRAL_PAGE } from "@/lib/referrals";

// "Ahora no" o la X: se vuelve a mostrar una semana después.
const SNOOZE_DAYS = 7;
// A una tienda recién creada no se le pide que recomiende el primer día:
// primero que conozca posib (y que pasen la bienvenida y los otros avisos).
const MIN_DAYS_OF_USE = 3;
const DAY_MS = 24 * 60 * 60 * 1000;

const keyFor = (tenant: string) => `posib:anuncio-referidos:${tenant}`;
type Stored = { done?: boolean; snoozeUntil?: number };

function readState(key: string): Stored {
  try {
    return JSON.parse(localStorage.getItem(key) || "{}") as Stored;
  } catch {
    return {};
  }
}
function writeState(key: string, value: Stored) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sin almacenamiento: el aviso puede volver a salir, no es grave */
  }
}

// Otro modal abierto (informe mensual, novedades, bienvenida…): esperar.
const otherModalOpen = () =>
  !!document.querySelector(
    '[data-blocking-modal]:not([data-referral-announcement]), [role="dialog"][data-state="open"], .swal2-container'
  );

/**
 * Aviso al entrar a la cuenta: "Trae otra tienda y gana un mes gratis". Lleva a
 * Recomienda y gana, donde está el enlace para enviar por WhatsApp. Si dice
 * "Ahora no" se vuelve a mostrar en una semana; si abre la página (desde el
 * aviso o desde el menú) ya no sale más en ese dispositivo.
 */
export function ReferralAnnouncement() {
  const router = useRouter();
  const pathname = usePathname();
  const { getToken } = useAuth();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const key = keyFor(getSelectedTenantId() || "propia");

  // Si entra a la página por su cuenta, ya conoce el programa.
  useEffect(() => {
    if (pathname?.startsWith(REFERRAL_PAGE)) writeState(key, { done: true });
  }, [pathname, key]);

  useEffect(() => {
    const state = readState(key);
    if (state.done) return;
    if (state.snoozeUntil && Date.now() < state.snoozeUntil) return;

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let timer: number | undefined;

    const show = () => {
      if (cancelled || readState(key).done) return;
      if (!otherModalOpen()) {
        setOpen(true);
        return;
      }
      observer = new MutationObserver(() => {
        if (!otherModalOpen()) {
          observer?.disconnect();
          // Pausa corta para no encadenar un aviso pegado al otro.
          timer = window.setTimeout(() => {
            if (!cancelled && !readState(key).done && !otherModalOpen()) setOpen(true);
          }, 800);
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    };

    (async () => {
      try {
        const profile = await getUserProfile(getToken);
        const created = profile?.created_at ? new Date(profile.created_at).getTime() : NaN;
        if (Number.isFinite(created) && Date.now() - created < MIN_DAYS_OF_USE * DAY_MS) return;
      } catch {
        return; // sin datos no se molesta al tendero
      }
      if (cancelled) return;
      // Después de la carga inicial y de los otros avisos del panel.
      timer = window.setTimeout(show, 3000);
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.clearTimeout(timer);
    };
  }, [getToken, key]);

  const later = () => {
    writeState(key, { snoozeUntil: Date.now() + SNOOZE_DAYS * DAY_MS });
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    buttonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && later();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center modal-backdrop p-4"
      style={{ pointerEvents: "auto" }}
      onClick={later}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="anuncio-referidos-titulo"
        data-blocking-modal
        data-referral-announcement
        className="relative w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-2 bg-brand" aria-hidden="true" />
        <button
          type="button"
          onClick={later}
          aria-label="Cerrar"
          className="absolute right-3 top-4 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="px-6 pb-6 pt-5">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-light text-brand">
            <Gift className="h-6 w-6" />
          </div>
          <p className="mt-4 text-xs font-medium text-brand">Recomienda y gana</p>
          <h2 id="anuncio-referidos-titulo" className="mt-1 pr-8 text-2xl font-semibold text-gray-900">
            Trae otra tienda y gana un mes gratis
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-gray-600">
            Envíale tu enlace a otro tendero. Cuando pague su primer mes de posib, tu próximo mes es gratis.
          </p>
          <p className="mt-3 flex items-start gap-2 text-sm leading-relaxed text-gray-800">
            <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <span>Se envía por WhatsApp con un toque. No hay límite de tiendas.</span>
          </p>

          <Button
            ref={buttonRef}
            className="mt-6 h-12 w-full text-base"
            onClick={() => {
              writeState(key, { done: true });
              setOpen(false);
              router.push(REFERRAL_PAGE);
            }}
          >
            Ver mi enlace
          </Button>
          <button
            type="button"
            onClick={later}
            className="mt-2 h-10 w-full rounded-md text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900"
          >
            Ahora no
          </button>
        </div>
      </div>
    </div>
  );
}
