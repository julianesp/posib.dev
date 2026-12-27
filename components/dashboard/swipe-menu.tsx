"use client";

// Menú lateral con gesto en el celular: deslizar el dedo hacia la derecha desde
// el lado izquierdo abre las opciones; hacia la izquierda las cierra.
// SwipeHint deja un asa en el borde izquierdo y enseña el gesto con una
// animación de 1,5 s cada vez que se abre la app (se apaga en Configuración).

import { useEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

const START_ZONE = 0.4; // el gesto empieza en el 40 % izquierdo de la pantalla
const MIN_DX = 70; // px horizontales para que cuente
const USED_KEY = "posib-swipe-used";

/** ¿El toque empezó dentro de algo que se desliza solo de lado, un campo o un modal? */
function blocksSwipe(target: EventTarget | null): boolean {
  let el = target instanceof Element ? target : null;
  if (!el) return false;
  if (el.closest("input, textarea, select, [role='dialog'], .swal2-container, [data-no-swipe]")) return true;
  while (el && el !== document.body) {
    if (el instanceof HTMLElement && el.scrollWidth > el.clientWidth + 2) {
      const ox = getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

export function useEdgeSwipe({
  enabled,
  isOpen,
  onOpen,
  onClose,
}: {
  enabled: boolean;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}) {
  // Refs para no re-suscribir los listeners en cada render.
  const state = useRef({ isOpen, onOpen, onClose });
  useEffect(() => {
    state.current = { isOpen, onOpen, onClose };
  });

  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number } | null = null;
    let cancelled = false;

    const onStart = (e: TouchEvent) => {
      start = null;
      cancelled = false;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const open = state.current.isOpen;
      if (!open && (t.clientX > window.innerWidth * START_ZONE || blocksSwipe(e.target))) return;
      start = { x: t.clientX, y: t.clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start || cancelled) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      // Movimiento más vertical que horizontal: es scroll, no el gesto.
      if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) cancelled = true;
    };
    const onEnd = (e: TouchEvent) => {
      if (!start || cancelled) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      start = null;
      if (Math.abs(dx) < MIN_DX || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const { isOpen: open, onOpen: openFn, onClose: closeFn } = state.current;
      if (dx > 0 && !open) {
        openFn();
        try {
          localStorage.setItem(USED_KEY, "1");
        } catch {
          /* sin almacenamiento: solo se repetiría la pista */
        }
      } else if (dx < 0 && open) {
        closeFn();
      }
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
    };
  }, [enabled]);
}

/**
 * Pista del gesto en el celular, para que el menú se encuentre fácil:
 * - un asa fija en el borde izquierdo (tocarla también abre el menú, para
 *   quien no puede o no sabe deslizar), y
 * - la animación del dedo (1,5 s) cada vez que se abre la app.
 * Se apaga desde Configuración → Menú lateral (lib/swipe-hint.ts).
 */
export function SwipeHint({ enabled, onOpen }: { enabled: boolean; onOpen: () => void }) {
  const [animating, setAnimating] = useState(false);
  const played = useRef(false);

  useEffect(() => {
    if (!enabled || played.current) return;
    played.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Un respiro para que la pantalla termine de pintarse antes de la pista.
    const delay = setTimeout(() => {
      setAnimating(true);
      timer = setTimeout(() => setAnimating(false), 1500);
    }, 400);
    return () => {
      clearTimeout(delay);
      if (timer) clearTimeout(timer);
      played.current = false;
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        aria-label="Abrir el menú (también puedes deslizar el dedo desde la izquierda)"
        title="Abrir el menú"
        data-no-swipe
        className="swipe-handle fixed left-0 top-1/2 z-[55] flex h-16 w-5 -translate-y-1/2 cursor-pointer items-center justify-start md:hidden"
      >
        <span className="swipe-handle__bar flex h-14 w-3 items-center justify-center rounded-r-full">
          <ChevronRight className="h-3 w-3 text-white" strokeWidth={3} />
        </span>
      </button>
      {animating && (
        <div
          aria-hidden="true"
          className="swipe-hint pointer-events-none fixed left-0 top-1/2 z-[60] -translate-y-1/2 md:hidden"
        >
          <div className="swipe-hint__track">
            <span className="swipe-hint__finger" />
            <ChevronRight className="swipe-hint__arrow h-6 w-6" />
          </div>
        </div>
      )}
    </>
  );
}
