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

  const instalar = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    // Un aviso de instalación solo se puede usar una vez.
    setPrompt(null);
    setEstado(outcome === "accepted" ? "recien-instalada" : "manual");
  };

  if (estado === "instalada" || estado === "recien-instalada") {
    return (
      <div className="rounded-xl bg-emerald-50 p-5 text-emerald-900">
        <p className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-5 w-5" />
          posib ya está instalado en este computador
        </p>
        <p className="mt-1 text-sm">
          Ábrelo desde el ícono de posib en el escritorio o en el menú Inicio y
          sigue los pasos de abajo.
        </p>
        <a
          href="/dashboard/pos"
          className="mt-3 inline-flex h-10 items-center rounded-md bg-brand px-5 text-sm font-medium !text-white hover:bg-brand-hover"
        >
          Abrir el punto de venta
        </a>
      </div>
    );
  }

  if (estado === "lista") {
    return (
      <button
        type="button"
        onClick={instalar}
        className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-xl bg-brand px-6 py-3 text-base font-semibold text-white shadow-lg transition-colors hover:bg-brand-hover sm:w-auto sm:px-8 sm:text-lg"
      >
        <Download className="h-6 w-6 shrink-0" />
        <span className="sm:hidden">Instalar posib</span>
        <span className="hidden sm:inline">Instalar posib en este computador</span>
      </button>
    );
  }

  if (estado === "otro-navegador") {
    return (
      <div className="rounded-xl bg-amber-50 p-5 text-amber-900">
        <p className="font-semibold">Abre esta página en Google Chrome o Microsoft Edge</p>
        <p className="mt-1 text-sm">
          Este navegador no deja instalar posib. Copia la dirección{" "}
          <strong>posib.dev/descargar</strong> y ábrela en Chrome o Edge (Edge ya
          viene en todos los computadores con Windows).
        </p>
      </div>
    );
  }

  if (estado === "manual") {
    return (
      <div className="rounded-xl bg-white/10 p-5 text-gray-200">
        <p className="flex items-center gap-2 font-semibold text-white">
          <MonitorDown className="h-5 w-5" />
          Instálalo desde el navegador
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>
            <strong>Chrome:</strong> toca el ícono de instalar al final de la barra
            de direcciones, o abre el menú ⋮ y busca <em>Instalar posib.dev</em>{" "}
            (a veces está dentro de <em>Transmitir, guardar y compartir</em>).
          </li>
          <li>
            <strong>Edge:</strong> abre el menú ⋯, entra a <em>Aplicaciones</em> y
            toca <em>Instalar este sitio como una aplicación</em>.
          </li>
        </ul>
        <p className="mt-2 text-sm text-gray-400">
          Si no aparece la opción, puede que posib ya esté instalado en este
          computador: búscalo en el menú Inicio.
        </p>
      </div>
    );
  }

  return (
    <div className="inline-flex h-14 items-center gap-3 rounded-xl bg-white/10 px-8 text-gray-300">
      <Download className="h-6 w-6 animate-pulse" />
      Preparando la instalación…
    </div>
  );
}
