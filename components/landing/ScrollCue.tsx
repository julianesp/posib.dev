"use client";

import { ChevronUp } from "lucide-react";

/**
 * Flechas al pie de la portada que invitan a deslizar el dedo hacia arriba
 * (el gesto para ver más en el celular). Rebotan suave hacia arriba (se quedan
 * quietas con prefers-reduced-motion) y, al tocarlas, llevan a la sección
 * siguiente.
 *
 * Va centrada abajo: la esquina izquierda es del botón de WhatsApp y la derecha
 * de "volver arriba", así que no se tapan. Está dentro de la portada (absolute),
 * así que se va sola al bajar.
 */
export default function ScrollCue({ targetId }: { targetId: string }) {
  const goNext = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(targetId);
    if (!target) return;
    e.preventDefault();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  return (
    <a
      href={`#${targetId}`}
      onClick={goNext}
      aria-label="Desliza para ver más"
      title="Desliza para ver más"
      className="lp-scroll-cue absolute left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 rounded-full px-3 py-1 text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      style={{ bottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      <span className="lp-scroll-cue-arrow flex flex-col items-center leading-none">
        <ChevronUp className="h-7 w-7" strokeWidth={2.5} aria-hidden="true" />
        <ChevronUp className="-mt-4 h-7 w-7 opacity-50" strokeWidth={2.5} aria-hidden="true" />
      </span>
      <span className="lp-muted text-[11px] font-medium uppercase tracking-widest">
        Desliza
      </span>
    </a>
  );
}
