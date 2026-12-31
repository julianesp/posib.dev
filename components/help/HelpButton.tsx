"use client";

import { HelpCircle } from "lucide-react";
import { useAyuda } from "@/components/ayuda/AyudaProvider";
import { cn } from "@/lib/utils";

/**
 * «¿Dudas?»: abre las ayudas de la pantalla actual (components/ayuda/), desde
 * donde también se llega a la guía paso a paso. Con texto en pantallas grandes;
 * en el celular solo el ícono, porque la barra va llena.
 */
export default function HelpButton({ className, iconOnly = false }: { className?: string; iconOnly?: boolean }) {
  const openAyuda = useAyuda();

  return (
    <button
      type="button"
      onClick={() => openAyuda()}
      aria-label="¿Dudas? Ver ayudas de esta pantalla"
      title="¿Dudas? Ver ayudas de esta pantalla"
      className={cn(
        "inline-flex h-9 min-w-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
        className,
      )}
    >
      <HelpCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
      {!iconOnly && <span className="hidden lg:inline">¿Dudas?</span>}
    </button>
  );
}
