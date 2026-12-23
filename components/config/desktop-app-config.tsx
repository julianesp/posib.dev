"use client";

import { CheckCircle2, Download, Monitor } from "lucide-react";
import { useDesktopInstall } from "@/components/install/use-desktop-install";
import { InstallHelpText } from "@/components/landing/InstallDesktopApp";

/**
 * Fila de Configuración: "Descargar posib" para instalarlo en este equipo y
 * vender aunque se vaya el internet. Mismo aviso de instalar que /descargar.
 */
export function DesktopAppConfig() {
  const { estado, instalar, ayuda } = useDesktopInstall();
  const instalada = estado === "instalada" || estado === "recien-instalada";

  return (
    <div className="card-paper rounded-xl border bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <Monitor className="h-5 w-5 shrink-0 text-brand" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold leading-tight">posib en tu computador</p>
          <p className="text-xs text-gray-500">
            Instálalo en este equipo y sigue vendiendo aunque se vaya el internet
          </p>
        </div>
        {instalada ? (
          <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Ya está instalado
          </span>
        ) : (
          <button
            type="button"
            onClick={instalar}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md bg-brand px-3 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
          >
            <Download className="h-4 w-4" />
            Descargar posib
          </button>
        )}
      </div>
      {ayuda && !instalada && (
        <p className="mt-2 text-xs text-gray-600">
          <InstallHelpText otroNavegador={estado === "otro-navegador"} />
        </p>
      )}
    </div>
  );
}
