"use client";

import { useEffect } from "react";
import { CheckCircle2, Download, MonitorDown } from "lucide-react";
import { registerServiceWorker } from "@/lib/register-sw";
import { useDesktopInstall } from "@/components/install/use-desktop-install";

/**
 * Botón "Descargar posib" de /descargar.
 *
 * posib se instala como app del navegador (PWA): Chrome y Edge la ponen en el
 * escritorio y en el menú Inicio, abre en su propia ventana y trabaja sin
 * internet con la copia que guarda el POS. Es el mismo sistema y la misma
 * cuenta que en el navegador.
 */
export function InstallDesktopApp() {
  const { estado, instalar, ayuda } = useDesktopInstall();

  useEffect(() => {
    // El service worker es el que deja abrir el POS sin internet.
    registerServiceWorker().catch(() => {});
  }, []);

  if (estado === "instalada" || estado === "recien-instalada") {
    return (
      <div className="flex flex-col items-center gap-3">
        <p className="flex items-center gap-2 font-semibold text-emerald-300">
          <CheckCircle2 className="h-5 w-5" />
          posib ya está instalado en este computador
        </p>
        <a
          href="/dashboard/pos"
          className="inline-flex h-12 items-center rounded-xl bg-brand px-6 font-semibold !text-white hover:bg-brand-hover"
        >
          Abrir posib
        </a>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4">
      <button
        type="button"
        onClick={instalar}
        className="inline-flex h-14 items-center justify-center gap-3 rounded-xl bg-brand px-8 text-lg font-semibold text-white shadow-lg transition-colors hover:bg-brand-hover"
      >
        <Download className="h-6 w-6 shrink-0" />
        Descargar posib
      </button>
      {ayuda && (
        <p className="max-w-md text-sm text-gray-300">
          <MonitorDown className="mr-1 inline h-4 w-4" />
          <InstallHelpText otroNavegador={estado === "otro-navegador"} />
        </p>
      )}
    </div>
  );
}

export function InstallHelpText({ otroNavegador }: { otroNavegador: boolean }) {
  return otroNavegador
    ? <>Abre posib.dev/descargar en Google Chrome o Microsoft Edge para instalarlo.</>
    : <>Toca el ícono de instalar al final de la barra de direcciones del navegador. Si no aparece, posib ya está instalado: búscalo en el menú Inicio.</>;
}
