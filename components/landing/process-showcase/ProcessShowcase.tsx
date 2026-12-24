"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { ArrowRight, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Phone } from "./ui";
import s from "./ProcessShowcase.module.css";
import { SCENES, type Scene } from "./scenes";
import { usePrefersReducedMotion } from "./use-prefers-reduced-motion";

const STEP_MS = 2800;
const HOLD_MS = 3600;
// Por debajo de 1024 px hay que leer el paso en la tarjeta y mirar la
// animación a la vez, así que cada paso dura más (1,5 veces).
const STEP_MS_MOBILE = 4200;
const HOLD_MS_MOBILE = 5400;

const BELOW_LG = "(max-width: 1023px)";

function subscribeBelowLg(onChange: () => void) {
  const mq = window.matchMedia(BELOW_LG);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function useIsBelowLg() {
  return useSyncExternalStore(
    subscribeBelowLg,
    () => window.matchMedia(BELOW_LG).matches,
    () => false,
  );
}

function ScenePlayer({
  scene,
  playing,
  cycle,
  paused,
  showPauseControl,
  onEnd,
  onInteract,
  onTogglePause,
}: {
  scene: Scene;
  playing: boolean;
  cycle: boolean;
  paused: boolean;
  showPauseControl: boolean;
  onEnd: () => void;
  onInteract: () => void;
  onTogglePause: () => void;
}) {
  const [step, setStep] = useState(0);
  const last = scene.steps.length - 1;
  const belowLg = useIsBelowLg();
  const stepMs = belowLg
    ? step === last
      ? HOLD_MS_MOBILE
      : STEP_MS_MOBILE
    : step === last
      ? HOLD_MS
      : STEP_MS;

  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => {
      if (step < last) setStep(step + 1);
      else if (cycle) onEnd();
      else setStep(0);
    }, stepMs);
    return () => window.clearTimeout(id);
  }, [playing, step, last, cycle, stepMs, onEnd]);

  const goTo = (i: number) => {
    onInteract();
    setStep(i);
  };

  const pauseLabel = paused ? "Reproducir animación" : "Pausar animación";

  return (
    <div
      id="showcase-panel"
      role="tabpanel"
      aria-labelledby={`showcase-tab-${scene.id}`}
      // Por debajo de 1024 px: una sola columna (qué se está viendo arriba,
      // celular más pequeño debajo) para que ambos quepan juntos en pantalla.
      // lg:contents: desde 1024 px el panel no arma su propia grilla; sus piezas
      // se ubican en la grilla de la sección (texto a la izquierda, celular a la derecha).
      className="mx-auto mt-4 flex max-w-md flex-col items-stretch gap-4 lg:contents"
    >
      {/* Celular y tableta: tarjeta con el proceso, el paso que se reproduce y
          su avance, justo encima de la animación. */}
      <div className="lp-card lp-border rounded-2xl border p-3.5 lg:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            {scene.badge && (
              <span className="mb-1.5 inline-block rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-semibold text-brand">
                {scene.badge}
              </span>
            )}
            <h3 className="lp-text text-[15px] font-bold leading-snug">
              {scene.title}
            </h3>
          </div>
          {showPauseControl && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label={pauseLabel}
              title={pauseLabel}
              className="lp-badge -my-1 -mr-1 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full border"
            >
              {paused ? (
                <Play className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Pause className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        <ol className="mt-2 flex gap-1.5" aria-label="Pasos">
          {scene.steps.map((item, i) => {
            const active = i === step;
            const done = i < step;
            return (
              <li key={item.title} className="flex-1">
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={active ? "step" : undefined}
                  aria-label={`Paso ${i + 1}: ${item.title}`}
                  className="flex h-11 w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg"
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-semibold ${
                      active || done ? "bg-brand text-white" : "lp-badge border"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="lp-badge relative h-1 w-full overflow-hidden rounded-full">
                    {(done || active) && (
                      <span
                        // Se reinicia con cada paso y al reanudar, igual que el temporizador.
                        key={`${step}-${playing}`}
                        className={`absolute inset-0 rounded-full bg-brand ${
                          active && playing ? s.progress : ""
                        }`}
                        style={
                          active && playing
                            ? { animationDuration: `${stepMs}ms` }
                            : undefined
                        }
                      />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Todos los pasos en la misma celda: la tarjeta toma la altura del
            texto más largo y no salta al cambiar de paso. */}
        <div className="mt-2 grid">
          {scene.steps.map((item, i) => {
            const active = i === step;
            return (
              <div
                key={item.title}
                aria-hidden={!active}
                className={`col-start-1 row-start-1 transition-opacity duration-300 motion-reduce:transition-none ${
                  active ? "opacity-100" : "invisible opacity-0"
                }`}
              >
                <p className={`text-xs font-semibold ${s.stepLabel}`}>
                  Paso {i + 1} de {scene.steps.length}
                </p>
                <p className="lp-text mt-0.5 text-sm font-semibold">
                  {item.title}
                </p>
                <p className="lp-muted mt-0.5 text-sm leading-snug">
                  {item.text}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="hidden lg:col-start-1 lg:row-start-3 lg:mt-8 lg:block lg:self-start">
        {scene.badge && (
          <span className="mb-3 inline-block rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-semibold text-brand">
            {scene.badge}
          </span>
        )}
        <h3 className="lp-text text-xl font-bold sm:text-2xl">{scene.title}</h3>
        <p className="lp-muted mt-2 text-base">{scene.blurb}</p>
      </div>

      <div className="flex flex-col items-center lg:col-start-2 lg:row-span-5 lg:row-start-1 lg:self-center">
        {/* En el celular la maqueta se dibuja más pequeña (ver .phoneFit). */}
        <div className={s.phoneFit}>
          <Phone>
            <scene.Screen step={step} />
          </Phone>
        </div>
        {showPauseControl && (
          <button
            type="button"
            onClick={onTogglePause}
            className="lp-badge mt-3 hidden h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium lg:inline-flex"
          >
            {paused ? (
              <Play className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Pause className="h-4 w-4" aria-hidden="true" />
            )}
            {pauseLabel}
          </button>
        )}
      </div>

      <ol className="hidden space-y-1.5 lg:col-start-1 lg:row-start-4 lg:mt-3 lg:block lg:self-start">
        {scene.steps.map((item, i) => {
          const active = i === step;
          return (
            <li key={item.title}>
              <button
                type="button"
                onClick={() => goTo(i)}
                aria-current={active ? "step" : undefined}
                className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "lp-card lp-border ring-1 ring-brand/40"
                    : "border-transparent"
                }`}
              >
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                    active ? "bg-brand text-white" : "lp-badge border"
                  }`}
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block text-sm font-semibold ${
                      active ? "lp-text" : "lp-muted"
                    }`}
                  >
                    {item.title}
                  </span>
                  <span
                    className={`grid transition-[grid-template-rows] duration-300 motion-reduce:transition-none ${
                      active ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    <span className="overflow-hidden">
                      <span className="lp-muted block pt-1 text-sm leading-snug">
                        {item.text}
                      </span>
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function ProcessShowcase() {
  const [index, setIndex] = useState(0);
  const [cycle, setCycle] = useState(true);
  const [userPaused, setUserPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const reduced = usePrefersReducedMotion();
  const rootRef = useRef<HTMLElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const scene = SCENES[index];
  const playing = inView && !userPaused && !keyboardFocus && !reduced;

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.2 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const tab = tabRefs.current[index];
    const list = tab?.parentElement;
    if (!tab || !list) return;
    list.scrollTo({
      left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2,
      behavior: reduced ? "auto" : "smooth",
    });
  }, [index, reduced]);

  const nextScene = useCallback(
    () => setIndex((i) => (i + 1) % SCENES.length),
    [],
  );

  const select = (i: number) => {
    setIndex(i);
    setCycle(false);
    setUserPaused(false);
  };

  const onTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = SCENES.length;
    let next = -1;
    if (e.key === "ArrowRight") next = (index + 1) % n;
    else if (e.key === "ArrowLeft") next = (index - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next < 0) return;
    e.preventDefault();
    select(next);
    tabRefs.current[next]?.focus();
  };

  const onFocusCapture = (e: FocusEvent<HTMLDivElement>) => {
    if (e.target.matches(":focus-visible")) setKeyboardFocus(true);
  };

  const onBlurCapture = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setKeyboardFocus(false);
  };

  return (
    <section
      id="como-funciona"
      ref={rootRef}
      className="lp-section-sep scroll-mt-24 border-t"
    >
      {/* Desde 1024 px: dos columnas (título, pestañas, pasos y botón a la
          izquierda; celular a la derecha) para que todo quepa en ~800 px de alto. */}
      <div className="container mx-auto px-4 py-16 md:py-24 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start lg:gap-x-16 lg:py-14">
        <div className="mx-auto max-w-2xl text-center lg:col-start-1 lg:row-start-1 lg:mx-0 lg:max-w-none lg:text-left">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-brand">
            Así se usa
          </p>
          <h2 className="lp-text text-2xl font-bold sm:text-3xl md:text-4xl">
            Mira cómo se hace cada cosa
          </h2>
          <p className="lp-muted mt-3 text-base">
            Elige un proceso y míralo paso a paso, tal como lo harías en tu
            tienda.
          </p>
        </div>

        <div
          onFocusCapture={onFocusCapture}
          onBlurCapture={onBlurCapture}
          className="mx-auto mt-8 max-w-5xl lg:contents"
        >
          <div
            role="tablist"
            aria-label="Procesos del sistema"
            onKeyDown={onTabKeyDown}
            className="relative flex gap-2 overflow-x-auto pb-2 md:flex-wrap md:justify-center md:overflow-visible lg:col-start-1 lg:row-start-2 lg:mt-6 lg:justify-start lg:pb-0"
          >
            {SCENES.map((item, i) => {
              const active = i === index;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  id={`showcase-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls="showcase-panel"
                  tabIndex={active ? 0 : -1}
                  onClick={() => select(i)}
                  className={`inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium ${
                    active
                      ? "border-brand bg-brand text-white"
                      : "lp-badge"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {item.tab}
                </button>
              );
            })}
          </div>

          <ScenePlayer
            key={scene.id}
            scene={scene}
            playing={playing}
            cycle={cycle}
            paused={userPaused}
            showPauseControl={!reduced}
            onEnd={nextScene}
            onInteract={() => setCycle(false)}
            onTogglePause={() => setUserPaused((p) => !p)}
          />
        </div>

        <div className="mt-12 text-center lg:col-start-1 lg:row-start-5 lg:mt-6 lg:text-left">
          <Link href="/sign-up">
            <Button
              size="lg"
              className="cursor-pointer bg-brand text-white shadow-lg shadow-brand/20 hover:bg-brand-hover"
            >
              Empezar gratis 30 días
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </Link>
        </div>
      </div>
    </section>
  );
}
