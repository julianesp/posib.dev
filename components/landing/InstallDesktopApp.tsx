"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, MonitorDown } from "lucide-react";
import { registerServiceWorker } from "@/lib/register-sw";

/**
 * Botón "Instalar posib en este computador" de /descargar.
 *
 * posib se instala como app del navegador (PWA): Chrome y Edge la ponen en el
 * escritorio y en el menú Inicio, abre en su propia ventana y trabaja sin
 * internet con la copia que guarda el POS. Es el mismo sistema y la misma
 * cuenta que en el navegador.
 *
 * `beforeinstallprompt` solo existe en Chrome/Edge. Si no llega (otro
 * navegador, o ya está instalada) se muestran los pasos a mano.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type Estado = "cargando" | "instalada" | "lista" | "manual" | "otro-navegador" | "recien-instalada";

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: window-controls-overlay)").matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isChromeOrEdge(): boolean {
  const ua = navigator.userAgent;
  return /Chrome\/|Edg\//.test(ua) && !/OPR\/|SamsungBrowser/.test(ua);
}

export function InstallDesktopApp() {
  const [estado, setEstado] = useState<Estado>("cargando");
  const [prompt, setPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    // El service worker es el que deja abrir el POS sin internet.
    registerServiceWorker().catch(() => {});

    if (isStandalone()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEstado("instalada");
      return;
    }

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as BeforeInstallPromptEvent);
      setEstado("lista");
    };
    const onInstalled = () => {
      setPrompt(null);
      setEstado("recien-instalada");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    // Si el navegador no ofrece instalar en unos segundos: ya está instalada en
    // este equipo o el navegador no lo permite. Se muestran los pasos a mano.
    const timer = setTimeout(() => {
      setEstado((e) => (e === "cargando" ? (isChromeOrEdge() ? "manual" : "otro-navegador") : e));
    }, 2500);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Sin aviso del navegador, el botón muestra cómo instalarlo a mano.
  const [ayuda, setAyuda] = useState(false);

  const instalar = async () => {
    if (!prompt) {
      setAyuda(true);
      return;
    }
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    // Un aviso de instalación solo se puede usar una vez.
    setPrompt(null);
    setEstado(outcome === "accepted" ? "recien-instalada" : "manual");
  };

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
          {estado === "otro-navegador"
            ? "Abre posib.dev/descargar en Google Chrome o Microsoft Edge para instalarlo."
            : "Toca el ícono de instalar al final de la barra de direcciones del navegador. Si no aparece, posib ya está instalado: búscalo en el menú Inicio."}
        </p>
      )}
    </div>
  );
}
