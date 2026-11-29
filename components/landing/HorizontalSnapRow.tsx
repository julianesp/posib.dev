"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Fila horizontal de tarjetas: las imágenes siempre quedan una al lado de la
 * otra. En celular y tablet se avanza con flechas (sin barra de desplazamiento,
 * aunque el dedo también desliza); desde md caben todas juntas y las flechas
 * no aparecen.
 */
export default function HorizontalSnapRow({
  label,
  children,
}: {
  /** Descripción para lectores de pantalla. */
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(true);

  const actualizar = () => {
    const el = ref.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 8);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };

  const mover = (direccion: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    // Avanza una tarjeta (ancho de la primera + el espacio entre tarjetas).
    const tarjeta = el.firstElementChild as HTMLElement | null;
    const paso = tarjeta ? tarjeta.offsetWidth + 16 : el.clientWidth * 0.8;
    const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: direccion * paso, behavior: reducir ? "auto" : "smooth" });
  };

  const botonFlecha =
    "absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white text-slate-900 shadow-lg ring-1 ring-black/10 transition-opacity hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:hidden";

  return (
    <div className="relative md:mx-auto md:max-w-6xl">
      <div
        ref={ref}
        role="list"
        aria-label={label}
        onScroll={actualizar}
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:gap-8 md:overflow-visible md:px-0"
      >
        {children}
      </div>

      <button
        type="button"
        aria-label="Imagen anterior"
        onClick={() => mover(-1)}
        disabled={!canPrev}
        className={`${botonFlecha} left-2 ${canPrev ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <ChevronLeft className="h-6 w-6" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Imagen siguiente"
        onClick={() => mover(1)}
        disabled={!canNext}
        className={`${botonFlecha} right-2 ${canNext ? "opacity-100" : "pointer-events-none opacity-0"}`}
      >
        <ChevronRight className="h-6 w-6" aria-hidden="true" />
      </button>
    </div>
  );
}
