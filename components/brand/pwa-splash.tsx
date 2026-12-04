"use client";

import { useEffect, useState } from "react";
import PosibLogo, { SIBUNDOY_TOTAL_MS } from "./posib-logo";

/**
 * Marca <html data-pwa> cuando la app corre instalada (PWA), antes de pintar,
 * para que el splash se vea desde el primer cuadro y no aparezca de golpe
 * después de hidratar. Excluye la tienda online, que es de cada tendero.
 */
export const PWA_INIT_SCRIPT = `(function(){try{
if(/^\\/(store|tienda)(\\/|$)/.test(location.pathname))return;
var q=["standalone","fullscreen","minimal-ui","window-controls-overlay"].some(function(m){return matchMedia("(display-mode: "+m+")").matches});
if(q||navigator.standalone===true)document.documentElement.setAttribute("data-pwa","");
}catch(e){}})();`;

/** Lo que se queda en pantalla después de que "posib" queda quieto. */
const HOLD_MS = 300;
const FADE_MS = 350;

/**
 * Splash animado al abrir la app instalada. El sistema operativo muestra
 * primero su imagen fija (ícono sobre background_color del manifest); en
 * cuanto carga la página, este splash —mismo fondo blanco— toma el relevo:
 * el logo se arma, dice "Sibundoy" y a los 3 s vuelve a "posib".
 * En el navegador normal no se muestra (lo oculta el CSS sin data-pwa).
 * Tocarlo lo cierra antes.
 */
export default function PwaSplash() {
  const [state, setState] = useState<"show" | "fade" | "gone">("show");

  useEffect(() => {
    // En el navegador normal el CSS ya lo tiene oculto; no hay nada que hacer.
    if (!document.documentElement.hasAttribute("data-pwa")) return;
    const t = setTimeout(() => setState("fade"), SIBUNDOY_TOTAL_MS + HOLD_MS);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (state !== "fade") return;
    const t = setTimeout(() => setState("gone"), FADE_MS);
    return () => clearTimeout(t);
  }, [state]);

  if (state === "gone") return null;

  return (
    <div
      className="pwa-splash"
      role="status"
      aria-label="Abriendo posib.dev"
      data-fade={state === "fade" ? "" : undefined}
      onClick={() => setState("fade")}
    >
      <PosibLogo size={64} enter sibundoy tone="light" />
    </div>
  );
}
