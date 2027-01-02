"use client";

import dynamic from "next/dynamic";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { HelpCircle } from "lucide-react";
import { PUNTOS, temaDeRuta, type PuntoAyuda } from "@/lib/ayuda/ayuda";
import { recordTool } from "@/lib/usage";
import { cn } from "@/lib/utils";

const AyudaPanel = dynamic(() => import("./AyudaPanel").then((m) => m.AyudaPanel), { ssr: false });

export interface AyudaAbierta {
  tema: string;
  preguntas: readonly string[];
}

const AyudaContext = createContext<((punto?: PuntoAyuda) => void) | null>(null);

/** Abre el panel de ayuda: de un punto concreto o, sin él, de la pantalla actual. */
export function useAyuda() {
  const open = useContext(AyudaContext);
  if (!open) throw new Error("useAyuda debe usarse dentro de <AyudaProvider>");
  return open;
}

/** «¿Tienes dudas?»: un solo panel de ayuda para todo el sistema. */
export function AyudaProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [abierta, setAbierta] = useState<AyudaAbierta | null>(null);

  const open = useCallback(
    (punto?: PuntoAyuda) => {
      recordTool("ayuda");
      setAbierta(punto ? PUNTOS[punto] : { tema: temaDeRuta(pathname), preguntas: [] });
    },
    [pathname],
  );

  // Botón de ayuda dentro de una ventana de SweetAlert (ver ayudaHtml): la cierra
  // como si tocara Cancelar y abre el panel.
  useEffect(() => {
    const onClick = async (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.("[data-ayuda-punto]");
      const punto = el?.getAttribute("data-ayuda-punto");
      if (!punto || !(punto in PUNTOS)) return;
      const { default: Swal } = await import("sweetalert2");
      Swal.close();
      open(punto as PuntoAyuda);
    };
    // En captura: SweetAlert detiene los clics dentro de su ventana.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [open]);

  return (
    <AyudaContext.Provider value={open}>
      {children}
      {abierta && <AyudaPanel {...abierta} onClose={() => setAbierta(null)} />}
    </AyudaContext.Provider>
  );
}

/** Enlace «¿Tienes dudas?» para poner dentro de una ventana o pantalla. */
export function AyudaButton({ punto, className }: { punto: PuntoAyuda; className?: string }) {
  const open = useAyuda();
  return (
    <button
      type="button"
      onClick={() => open(punto)}
      className={cn(
        "inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 rounded-lg text-sm font-medium text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
        className,
      )}
    >
      <HelpCircle className="h-4 w-4" aria-hidden="true" />
      ¿Tienes dudas?
    </button>
  );
}
