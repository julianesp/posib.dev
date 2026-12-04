"use client";

import { useEffect, useState } from "react";
import PosibLogo, { SIBUNDOY_TOTAL_MS } from "./posib-logo";
import { introPlayed, markIntroPlayed } from "./intro-once";

/** Tiempo mínimo en pantalla para que se alcance a ver cómo se arma el logo. */
const MIN_MS = 800;

/**
 * Pantalla de carga del dashboard: el logo se arma y, mientras se verifica la
 * sesión y la suscripción, el aro gira. Al terminar se desvanece.
 * En una carga completa (abrir la app, recargar) hace la presentación de 3 s
 * ("posib" → "poSibundoy" → "posib.dev"); si se llega navegando desde el inicio, donde ya
 * se vio, solo se arma el logo.
 */
export default function DashboardLoader({ show }: { show: boolean }) {
  const [intro] = useState(() => !introPlayed());
  const [minDone, setMinDone] = useState(false);
  const [spin, setSpin] = useState(false);
  const [gone, setGone] = useState(false);

  const visible = show || !minDone;

  useEffect(() => {
    if (intro) markIntroPlayed();
    const t1 = setTimeout(() => setMinDone(true), intro ? SIBUNDOY_TOTAL_MS : MIN_MS);
    const t2 = setTimeout(() => setSpin(true), 1200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [intro]);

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
      className="fixed inset-0 z-[200] flex items-center justify-center transition-opacity duration-300"
      style={{
        background: "var(--shell-canvas, #f6f3ec)",
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? "auto" : "none",
      }}
    >
      <PosibLogo size={64} enter sibundoy={intro} loading={spin} />
    </div>
  );
}
