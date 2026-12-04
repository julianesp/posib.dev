"use client";

import { useEffect, useState, type AnimationEvent, type CSSProperties } from "react";
import { introPlayed, markIntroPlayed } from "./intro-once";
import "./posib-logo.css";

/**
 * Presentación con "Sibundoy" (por el Valle de Sibundoy), por etapas:
 *   posib    se arma el logo y se lee "posib" (sin ".dev")
 *   valle    en el mismo instante la "s" pasa a "S" y crece "undoy":
 *            "poSibundoy" ("po" no se esconde nunca); se queda 3 s
 *   back     se contrae "undoy" y la "S" vuelve a "s"
 *   done     recién ahí aparece ".dev"
 * La letra cambia sin animación propia, para que no parpadee.
 */
type Stage = "posib" | "valle" | "back" | "done";

/*
 * Todo en 3 s (con la clase is-quick el armado del ícono también se acelera):
 *   0,00–1,00  se arma el ícono y se destapa "posib"
 *   1,05–1,45  "s" → "S" y crece "undoy"
 *   1,45–2,05  "poSibundoy" quieto
 *   2,05–2,45  se contrae a "posib"
 *   2,45–2,85  aparece ".dev"
 */
/** Momento (desde el montaje) en que se despliega "Sibundoy". */
const VALLE_AT_MS = 1050;
/** Desde que empieza a desplegarse hasta que empieza a contraerse. */
export const SIBUNDOY_MS = 1000;
/** Duración del despliegue / repliegue (igual que la transición en el CSS de is-quick). */
const FOLD_MS = 400;
const BACK_AT_MS = VALLE_AT_MS + SIBUNDOY_MS;
const DONE_AT_MS = BACK_AT_MS + FOLD_MS;
/** Duración total de la presentación: 3 s. */
export const SIBUNDOY_TOTAL_MS = 3000;

type PosibLogoProps = {
  /** Alto del ícono en px (el texto y los espacios escalan con él). */
  size?: number;
  /** Solo el ícono, sin el texto "posib.dev". */
  iconOnly?: boolean;
  /**
   * Color de las letras:
   * - "auto": oscuras en tema claro, claras cuando html[data-theme="dark"]
   * - "dark": siempre claras (para fondos oscuros fijos, como el footer)
   * - "light": siempre oscuras
   */
  tone?: "auto" | "dark" | "light";
  /** Animación de entrada, una sola vez al montarse. */
  enter?: boolean;
  /**
   * Con `enter`: después de armarse, "sib" se despliega en "Sibundoy" y a los
   * 3 s vuelve a "posib". Sin efecto si `iconOnly`.
   */
  sibundoy?: boolean;
  /**
   * Presentación completa (entrada + "Sibundoy") solo la primera vez que se
   * monta en esta carga de la página; las siguientes, el logo aparece quieto.
   */
  intro?: boolean;
  /** El punto late en bucle (sistema activo). */
  pulse?: boolean;
  /** El aro gira como indicador de carga. */
  loading?: boolean;
  /**
   * El texto pierde su "p" inicial ("osib.dev"): la "p" del ícono hace de
   * primera letra y el nombre se lee completo, "posib.dev".
   */
  joined?: boolean;
  className?: string;
};

export default function PosibLogo({
  size = 40,
  iconOnly = false,
  tone = "auto",
  enter: enterProp = false,
  sibundoy: sibundoyProp = false,
  intro = false,
  pulse = false,
  loading = false,
  joined = false,
  className = "",
}: PosibLogoProps) {
  // Con `intro`, se decide una sola vez al montar (el inicializador puede
  // correr dos veces en desarrollo, pero da lo mismo: aún no se marca).
  const [firstIntro] = useState(() => intro && !introPlayed());
  const enter = enterProp || firstIntro;
  const sibundoy = !iconOnly && enter && (sibundoyProp || firstIntro);

  useEffect(() => {
    if (firstIntro) markIntroPlayed();
  }, [firstIntro]);

  // Al terminar la entrada se quita la clase: si no, al salir el cursor el
  // punto volvería a su animación de entrada y se repetiría.
  const [entering, setEntering] = useState(enter);
  // La palabra se destapa aparte (si dependiera de is-entering, se cortaría
  // cuando cae el punto).
  const [wordEntering, setWordEntering] = useState(enter);
  const [stage, setStage] = useState<Stage>(sibundoy ? "posib" : "done");

  useEffect(() => {
    if (!sibundoy) return;
    const steps: [Stage, number][] = [
      ["valle", VALLE_AT_MS],
      ["back", BACK_AT_MS],
      ["done", DONE_AT_MS],
    ];
    const timers = steps.map(([next, ms]) => setTimeout(() => setStage(next), ms));
    return () => timers.forEach(clearTimeout);
  }, [sibundoy]);

  const upper = stage === "valle";

  const onAnimationEnd = (e: AnimationEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (entering && el.classList.contains("posib-logo__dot")) setEntering(false);
    if (wordEntering && el.classList.contains("posib-logo__word")) setWordEntering(false);
  };

  const classes = [
    "posib-logo",
    iconOnly && "posib-logo--icon-only",
    joined && "posib-logo--joined",
    tone === "auto" && "posib-logo--auto",
    tone === "dark" && "posib-logo--dark",
    entering && "is-entering",
    sibundoy && "is-quick",
    stage === "valle" && "is-valle",
    stage !== "done" && "is-nodev",
    pulse && "is-pulsing",
    loading && "is-loading",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span
      className={classes}
      style={{ "--posib-size": `${size}px` } as CSSProperties}
      role="img"
      aria-label="posib.dev"
      onAnimationEnd={onAnimationEnd}
    >
      <span className="posib-logo__icon" aria-hidden="true">
        <span className="posib-logo__stem" />
        <span className="posib-logo__ring" />
        <span className="posib-logo__dot" />
      </span>
      <span
        className={`posib-logo__word${wordEntering ? " is-word-entering" : ""}`}
        aria-hidden="true"
        translate="no"
      >
        {sibundoy ? (
          // Por partes, para que "Sibundoy" salga del "sib":
          // po + s/S + ib + [undoy] + [.dev]
          <>
            {joined ? "o" : "po"}
            {upper ? "S" : "s"}
            ib
            <span className="posib-logo__fold posib-logo__undoy">undoy</span>
            <span className="posib-logo__fold posib-logo__dev">
              <span className="posib-logo__tld">.dev</span>
            </span>
          </>
        ) : (
          <>
            {joined ? "osib" : "posib"}
            <span className="posib-logo__tld">.dev</span>
          </>
        )}
      </span>
    </span>
  );
}
