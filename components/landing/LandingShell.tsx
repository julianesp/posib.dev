import type { ReactNode } from "react";

/**
 * Contenedor de la landing. El fondo y los colores de cada tema están en
 * app/globals.css (bloque «Landing page») y dependen de html[data-theme], que
 * se fija en <head> antes de pintar. Por eso la página sale de una vez con su
 * tema, sin una primera pintada en oscuro mientras React se hidrata.
 */
export default function LandingShell({ children }: { children: ReactNode }) {
  return <div className="min-h-screen landing-root">{children}</div>;
}
