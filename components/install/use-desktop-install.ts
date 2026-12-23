"use client";

import { useEffect, useState } from "react";
import { isStandalone, promptInstall, useInstallPrompt } from "@/lib/install-prompt";

export type EstadoInstalacion =
  | "cargando"
  | "instalada"
  | "lista"
  | "manual"
  | "otro-navegador"
  | "recien-instalada";

function isChromeOrEdge(): boolean {
  const ua = navigator.userAgent;
  return /Chrome\/|Edg\//.test(ua) && !/OPR\/|SamsungBrowser/.test(ua);
}

/**
 * Lógica del botón "Descargar posib" (página /descargar y Configuración).
 * Si el navegador no ofrece instalar, `ayuda` queda en true al tocar el botón
 * para mostrar cómo hacerlo a mano.
 */
export function useDesktopInstall() {
  const aviso = useInstallPrompt();
  const [standalone, setStandalone] = useState(false);
  const [esperado, setEsperado] = useState(false);
  const [chromium, setChromium] = useState(true);
  const [ayuda, setAyuda] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStandalone(isStandalone());
    setChromium(isChromeOrEdge());
    // Si en unos segundos el navegador no ofrece instalar: ya está instalada en
    // este equipo o el navegador no lo permite.
    const timer = setTimeout(() => setEsperado(true), 2500);
    return () => clearTimeout(timer);
  }, []);

  let estado: EstadoInstalacion = "cargando";
  if (standalone) estado = "instalada";
  else if (aviso === "recien-instalada") estado = "recien-instalada";
  else if (aviso === "lista") estado = "lista";
  else if (esperado) estado = chromium ? "manual" : "otro-navegador";

  const instalar = async () => {
    const r = await promptInstall();
    if (r !== "accepted") setAyuda(true);
  };

  return { estado, instalar, ayuda };
}
