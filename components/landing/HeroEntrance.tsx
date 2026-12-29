"use client";

import { useEffect } from "react";

// Lo más que se espera al splash de la app instalada antes de arrancar igual.
const MAX_WAIT_MS = 3000;

/**
 * Arranca la entrada de los textos del precio de la portada (.lp-rise-in en
 * globals.css) cuando la página ya se ve: espera a que se vaya el splash de la
 * app instalada (dura ~1,3 s y tapaba la animación entera) y a que la pestaña
 * esté visible. Hasta entonces la animación queda en pausa en su primer cuadro.
 */
export default function HeroEntrance() {
  useEffect(() => {
    const root = document.documentElement;
    let done = false;
    let frame = 0;
    const go = () => {
      if (done) return;
      done = true;
      frame = requestAnimationFrame(() => root.classList.add("lp-hero-go"));
    };

    const ready = () =>
      document.visibilityState === "visible" && !document.querySelector(".pwa-splash");

    const timer = window.setInterval(() => {
      if (ready()) go();
    }, 100);
    const fallback = window.setTimeout(go, MAX_WAIT_MS);
    if (ready()) go();

    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fallback);
      cancelAnimationFrame(frame);
    };
  }, []);

  return null;
}
