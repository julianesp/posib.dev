"use client";

import { useEffect, useState, type AnimationEvent, type CSSProperties } from "react";
import { introPlayed, markIntroPlayed } from "./intro-once";
import "./posib-logo.css";

/**
 * "Sibundoy" (por el Valle de Sibundoy) se despliega desde el "sib" de posib:
 * la "s" se vuelve "S", se recogen "po" y ".dev" y aparece "undoy". A los 3 s
 * se recoge de nuevo y la "S" vuelve a minúscula.
 */
/** Momento (desde el montaje) en que "sib" empieza a desplegarse. */
const UNFOLD_AT_MS = 1700;
/** Cuánto se queda "Sibundoy" antes de volver a "posib". */
export const SIBUNDOY_MS = 3000;
/** Duración del despliegue / repliegue (igual que la transición en el CSS). */
const FOLD_MS = 600;
/** Duración total de la presentación con "Sibundoy" (hasta que "posib" queda quieto). */
export const SIBUNDOY_TOTAL_MS = UNFOLD_AT_MS + SIBUNDOY_MS + FOLD_MS;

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
  const [valle, setValle] = useState(false);

  useEffect(() => {
    if (!sibundoy) return;
    const t1 = setTimeout(() => setValle(true), UNFOLD_AT_MS);
    const t2 = setTimeout(() => setValle(false), UNFOLD_AT_MS + SIBUNDOY_MS);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [sibundoy]);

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
    valle && "is-valle",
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
          // [po][s→S]ib[undoy][.dev]
          <>
            <span className="posib-logo__fold posib-logo__po">{joined ? "o" : "po"}</span>
            <span className="posib-logo__s" key={valle ? "S" : "s"}>
              {valle ? "S" : "s"}
            </span>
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
