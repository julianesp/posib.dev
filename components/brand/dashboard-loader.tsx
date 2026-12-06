"use client";

import { useEffect, useState } from "react";
import PosibLogo from "./posib-logo";

/**
 * Pantalla de carga del dashboard: el logo se arma y, mientras se verifica la
 * sesión y la suscripción, el aro gira. Al terminar se desvanece.
 * Solo se ve al INICIAR SESIÓN: en las cargas siguientes de la misma sesión
 * se entra directo (lib/fast-entry.ts).
 * Ya no hay presentación ni tiempo mínimo
 * (se quitó la de "Sibundoy" al entrar): solo se ve mientras carga de verdad.
 */
export default function DashboardLoader({ show }: { show: boolean }) {
  const [spin, setSpin] = useState(false);
  const [gone, setGone] = useState(false);

  const visible = show;

  useEffect(() => {
    const t = setTimeout(() => setSpin(true), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => setGone(true), 350);
    return () => clearTimeout(t);
  }, [visible]);

  if (gone) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Cargando posib.dev"
      className="dashboard-loader fixed inset-0 z-[200] flex items-center justify-center transition-opacity duration-300"
      style={{
        background: "var(--shell-canvas, #f6f3ec)",
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      {/* Si esta sesión ya entró antes, html[data-fast-entry] (script en
          app/layout.tsx, ver lib/fast-entry.ts) la oculta desde el primer cuadro. */}
      <PosibLogo size={64} enter loading={spin} />
    </div>
  );
}
