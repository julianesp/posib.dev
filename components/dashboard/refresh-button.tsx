'use client';

import { useEffect, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { toast } from 'sonner';

/** Clase de los botones redondeados de la barra de arriba (igual que el del tema). */
export const TRAY_ICON_BUTTON_CLASS =
  'inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 disabled:cursor-wait';

const reloadPage = () => window.location.reload();

interface Props {
  className?: string;
  /** Para pruebas: qué hacer en vez de recargar la página. */
  onReload?: () => void;
}

/**
 * Botón "Actualizar": vuelve a cargar la página para traer los datos al día.
 * Sirve sobre todo en la app instalada (computador o celular), donde no se ve
 * el botón de recargar del navegador.
 *
 * - Sin internet no recarga (la página podría no volver a abrir): avisa.
 * - Lo que no se ha guardado lo cuida cada página con `beforeunload` (el
 *   navegador pregunta antes de recargar). El carrito del Punto de venta ya
 *   queda guardado en este equipo y vuelve al recargar.
 */
export function RefreshButton({ className = TRAY_ICON_BUTTON_CLASS, onReload = reloadPage }: Props) {
  const [spinning, setSpinning] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleClick = () => {
    if (spinning) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.info('Sin internet no se puede actualizar. Cuando vuelva la conexión, toca de nuevo.');
      return;
    }
    setSpinning(true);
    // Un instante para que se vea girar antes de recargar.
    timer.current = setTimeout(() => {
      onReload();
      // Si la recarga se cancela (por ejemplo, el navegador preguntó por cambios
      // sin guardar y el tendero dijo que no), el botón vuelve a quedar listo.
      timer.current = setTimeout(() => setSpinning(false), 4000);
    }, 150);
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={spinning}
      aria-label="Actualizar"
      aria-busy={spinning}
      title="Actualizar la página"
      className={className}
    >
      <RotateCw
        className={`h-5 w-5 ${spinning ? 'animate-spin motion-reduce:animate-none' : ''}`}
        aria-hidden="true"
      />
    </button>
  );
}
