"use client";

import { useEffect, useState, type AnimationEvent, type CSSProperties } from "react";
import { introPlayed, markIntroPlayed } from "./intro-once";
import "./posib-logo.css";

/** Texto con el que arranca la presentación (el Valle de Sibundoy). */
export const SIBUNDOY_WORD = "Sibundoy";
/** Tiempo desde el montaje hasta que "Sibundoy" empieza a volverse "posib". */
export const SIBUNDOY_MS = 3000;
/** Duración total de la presentación con "Sibundoy" (hasta que "posib" queda quieto). */
export const SIBUNDOY_TOTAL_MS = SIBUNDOY_MS + 900;

/** Fases del texto: entra "Sibundoy", sale, entra "posib", quieto. */
type WordPhase = "valle-in" | "valle-out" | "posib-in" | "posib-late" | "still";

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
   * Con `enter`: el texto arranca diciendo "Sibundoy" y a los 3 s vuelve a
   * "posib". Sin efecto si `iconOnly`.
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
  const [word, setWord] = useState<WordPhase>(
    sibundoy ? "valle-in" : enter ? "posib-late" : "still",
  );

  useEffect(() => {
    if (!sibundoy) return;
    // Sin animaciones (prefers-reduced-motion) no llega animationend: se
    // cambia el texto directo. El segundo temporizador es la red de seguridad
    // por si el evento no llega por otra razón.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t1 = setTimeout(() => setWord(reduced ? "still" : "valle-out"), SIBUNDOY_MS);
    const t2 = setTimeout(
      () => setWord((w) => (w === "valle-out" ? "posib-in" : w)),
      SIBUNDOY_MS + 450,
    );
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [sibundoy]);

  const onAnimationEnd = (e: AnimationEvent<HTMLElement>) => {
    const el = e.target as HTMLElement;
    if (entering && el.classList.contains("posib-logo__dot")) {
      setEntering(false);
    }
    if (el.classList.contains("posib-logo__word")) {
      if (word === "valle-out") setWord("posib-in");
      else if (word === "posib-in" || word === "posib-late") setWord("still");
    }
  };

  const showValle = word === "valle-in" || word === "valle-out";

  const classes = [
    "posib-logo",
    iconOnly && "posib-logo--icon-only",
    joined && !showValle && "posib-logo--joined",
    tone === "auto" && "posib-logo--auto",
    tone === "dark" && "posib-logo--dark",
    entering && "is-entering",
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
        className={`posib-logo__word${word === "still" ? "" : ` posib-logo__word--${word}`}`}
        aria-hidden="true"
        translate="no"
      >
        {showValle ? (
          SIBUNDOY_WORD
        ) : (
          <>
            {joined ? "osib" : "posib"}
            <span>.dev</span>
          </>
        )}
      </span>
    </span>
  );
}
