"use client";

// "¿Con cuánto paga?": ayuda para dar el cambio en efectivo, pensada para
// tenderos mayores a los que se les dificulta sumar y restar, incluso para
// quien no sabe leer:
// - Los billetes y monedas se dibujan con su color de verdad (el de $10.000
//   rojo, el de $50.000 morado, la moneda de $1.000 plateada con borde
//   dorado...), así se reconocen sin leer el número.
// - Cuántos billetes devolver se ve repetido en dibujo (dos billetes de
//   $5.000 = dos dibujos), no solo con el número.
// - Una voz en español dice el billete que se tocó y luego cuánto devolver y
//   con qué billetes. El parlante del resultado lo repite; el de arriba
//   apaga o enciende la voz (se recuerda en el equipo).
// - Abajo, cada forma de devolver se puede tocar: queda marcada y la voz la
//   dice (ej. "Devuelva dos billetes de 5.000"), por si no tiene el billete
//   de la forma más fácil.
// - Sin moneda de $50: ya casi no circula.
// Ver lib/cash-change.ts.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency, cn } from "@/lib/utils";
import {
  DENOMINATIONS,
  changeOptions,
  changeSpoken,
  optionChosenSpoken,
  quickPayments,
  splitChange,
  sumReceived,
  type CashKind,
} from "@/lib/cash-change";
import { canSpeak, speak, stopSpeaking } from "@/lib/a11y-audio";
import {
  ArrowLeftRight,
  Check,
  CircleAlert,
  HandCoins,
  RotateCcw,
  ShoppingBasket,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";

/** "$20.000" → "20.000" para dibujar dentro del billete. */
const short = (v: number) => new Intl.NumberFormat("es-CO").format(v);

/** Color principal de cada billete de la familia actual del Banco de la República. */
export const BILL_COLORS: Record<number, { bg: string; edge: string; ink: string }> = {
  100000: { bg: "#cfe8c6", edge: "#3f8a3a", ink: "#1f4d1c" }, // verde
  50000: { bg: "#e7d2ee", edge: "#8a3f9e", ink: "#4d1d5c" }, // morado
  20000: { bg: "#fbdcc0", edge: "#d9762b", ink: "#7a3a0c" }, // naranja
  10000: { bg: "#f6cfcf", edge: "#c23b3b", ink: "#6e1414" }, // rojo
  5000: { bg: "#ead9c3", edge: "#8a5a2b", ink: "#4a2c0f" }, // café
  2000: { bg: "#c9ecef", edge: "#1f8f9c", ink: "#0d4d55" }, // azul aguamarina
};

const SILVER = "#cfd3d8";
const GOLD = "#d9b24a";

/** Metal de cada moneda (familia de 2012). */
export const COIN_METAL: Record<number, { center: string; ring: string }> = {
  1000: { center: SILVER, ring: GOLD }, // centro plateado, borde dorado
  500: { center: GOLD, ring: SILVER }, // centro dorado, borde plateado
  200: { center: SILVER, ring: SILVER },
  100: { center: GOLD, ring: GOLD },
};

export const VOICE_KEY = "posib-cash-voice";

/** Voz encendida salvo que el tendero la haya apagado en este equipo. */
function voicePref(): boolean {
  try {
    return localStorage.getItem(VOICE_KEY) !== "off";
  } catch {
    return true;
  }
}

/**
 * Billete (rectángulo con su color y un círculo como el retrato) o moneda
 * (círculo con su metal): la forma y el color ayudan a reconocerlos sin leer.
 * `keep-light` evita que el modo oscuro les cambie el color.
 */
function Cash({
  value,
  kind,
  size = "md",
}: {
  value: number;
  kind: CashKind;
  size?: "sm" | "md";
}) {
  if (kind === "moneda") {
    const metal = COIN_METAL[value] ?? { center: SILVER, ring: SILVER };
    const style: CSSProperties = {
      background: metal.center,
      borderColor: metal.ring,
      color: "#1f2328",
      boxShadow: "inset 0 -3px 0 rgba(0,0,0,0.15)",
    };
    return (
      <span
        data-cash={value}
        style={style}
        className={cn(
          "keep-light inline-flex shrink-0 items-center justify-center rounded-full font-num font-bold",
          size === "sm" ? "h-11 w-11 border-[5px] text-[11px]" : "h-16 w-16 border-[7px] text-sm",
        )}
      >
        {short(value)}
      </span>
    );
  }
  const color = BILL_COLORS[value] ?? { bg: "#e5e7eb", edge: "#6b7280", ink: "#111827" };
  return (
    <span
      data-cash={value}
      style={{ background: color.bg, borderColor: color.edge, color: color.ink }}
      className={cn(
        "keep-light relative inline-flex shrink-0 items-center gap-1.5 overflow-hidden rounded-md border-2 font-num font-extrabold",
        size === "sm" ? "h-11 min-w-[5.5rem] px-1.5 text-sm" : "h-16 w-full px-2 text-lg",
      )}
    >
      {/* Círculo como el retrato del billete */}
      <span
        aria-hidden="true"
        style={{ background: color.edge }}
        className={cn("shrink-0 rounded-full opacity-70", size === "sm" ? "h-5 w-5" : "h-8 w-8")}
      />
      <span className="flex-1 text-center leading-none">{short(value)}</span>
    </span>
  );
}

/**
 * Cuántos billetes o monedas de un valor devolver, dibujados uno por uno
 * (hasta 6) para contarlos sin leer. Con más, el número y un solo dibujo.
 */
function CashPile({ value, kind, count }: { value: number; kind: CashKind; count: number }) {
  if (count > 6) {
    return (
      <span className="inline-flex items-center gap-1" data-pile={`${value}x${count}`}>
        <span className="font-num text-lg font-bold">{count} ×</span>
        <Cash value={value} kind={kind} size="sm" />
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1" data-pile={`${value}x${count}`}>
      {Array.from({ length: count }, (_, i) => (
        <Cash key={i} value={value} kind={kind} size="sm" />
      ))}
    </span>
  );
}

interface CashChangeModalProps {
  isOpen: boolean;
  total: number;
  onClose: () => void;
  /** Cobrar la venta (mismo botón "Procesar venta" del carrito). */
  onCharge: () => void;
}

export function CashChangeModal({ isOpen, total, onClose, onCharge }: CashChangeModalProps) {
  const [received, setReceived] = useState<number[]>([]);
  /** Forma de devolver marcada abajo (0 = la más fácil). */
  const [chosen, setChosen] = useState(0);
  const [voiceOn, setVoiceOn] = useState(true);
  const [hasVoice, setHasVoice] = useState(false);
  const speakTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const paid = sumReceived(received);
  const change = paid - total;
  const { leftover } = splitChange(change);
  const options = change > 0 ? changeOptions(change) : [];
  const missing = paid > 0 && change < 0 ? -change : 0;

  // Al abrir (siempre es con un toque, así el navegador deja hablar) se dice
  // qué hacer. Al cerrar se calla.
  useEffect(() => {
    const on = voicePref();
    setVoiceOn(on);
    setHasVoice(canSpeak());
    if (on) speak("Toque los billetes y monedas que le dio el cliente.");
    return () => {
      if (speakTimer.current) clearTimeout(speakTimer.current);
      stopSpeaking();
    };
  }, []);

  const sayResult = useCallback(
    (amount: number) => {
      const text = changeSpoken(total, amount);
      if (text) speak(text);
    },
    [total],
  );

  /** Dice el billete tocado y, cuando deja de tocar, cuánto devolver. */
  const announce = (next: number[], tapped?: number) => {
    if (!voiceOn) return;
    if (speakTimer.current) clearTimeout(speakTimer.current);
    if (tapped) speak(short(tapped));
    else stopSpeaking();
    const amount = sumReceived(next);
    if (amount > 0) speakTimer.current = setTimeout(() => sayResult(amount), tapped ? 1100 : 300);
  };

  const update = (next: number[], tapped?: number) => {
    setReceived(next);
    setChosen(0);
    announce(next, tapped);
  };

  const add = (v: number) => update([...received, v], v);

  /** Marca una forma de devolver y la dice en voz alta. */
  const choose = (i: number) => {
    setChosen(i);
    if (speakTimer.current) clearTimeout(speakTimer.current);
    const opt = options[i];
    if (hasVoice && opt) speak(optionChosenSpoken(opt));
  };

  const toggleVoice = () => {
    const next = !voiceOn;
    setVoiceOn(next);
    try {
      localStorage.setItem(VOICE_KEY, next ? "on" : "off");
    } catch {
      // Sin almacenamiento: vale solo por ahora.
    }
    if (speakTimer.current) clearTimeout(speakTimer.current);
    if (!next) stopSpeaking();
    else if (paid > 0) sayResult(paid);
    else speak("Voz encendida.");
  };

  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto p-4 sm:max-w-lg sm:p-6">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="text-xl">¿Con cuánto paga?</DialogTitle>
            {hasVoice && (
              <button
                type="button"
                onClick={toggleVoice}
                aria-pressed={voiceOn}
                aria-label={voiceOn ? "Apagar la voz" : "Encender la voz"}
                className={cn(
                  "flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center rounded-full border-2",
                  voiceOn ? "border-brand bg-brand-light text-brand" : "border-gray-300 text-gray-500",
                )}
              >
                {voiceOn ? <Volume2 className="h-6 w-6" /> : <VolumeX className="h-6 w-6" />}
              </button>
            )}
          </div>
          <DialogDescription>Toque los billetes y monedas que le dio el cliente.</DialogDescription>
        </DialogHeader>

        {/* Total y lo recibido, con dibujo para saber cuál es cuál */}
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-gray-50 p-2">
            <p className="flex items-center justify-center gap-1 text-xs text-gray-600">
              <ShoppingBasket className="h-5 w-5" aria-hidden="true" /> Total a cobrar
            </p>
            <p className="font-num text-2xl font-bold">{formatCurrency(total)}</p>
          </div>
          <div className="rounded-xl bg-gray-50 p-2">
            <p className="flex items-center justify-center gap-1 text-xs text-gray-600">
              <HandCoins className="h-5 w-5" aria-hidden="true" /> Le dieron
            </p>
            <p className="font-num text-2xl font-bold">{formatCurrency(paid)}</p>
          </div>
        </div>

        {/* Atajos: "pagó con un billete de..." */}
        {received.length === 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => update([total])}
              className="inline-flex items-center gap-1 rounded-full border border-brand/50 px-3 py-1.5 text-sm font-medium text-brand cursor-pointer"
            >
              <Check className="h-4 w-4" aria-hidden="true" /> Pagó exacto
            </button>
            {quickPayments(total).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => update([v], v)}
                className="rounded-full border border-brand/50 px-3 py-1.5 font-num text-sm font-medium text-brand cursor-pointer"
              >
                {formatCurrency(v)}
              </button>
            ))}
          </div>
        )}

        {/* Billetes y monedas para tocar, con sus colores */}
        <div className="grid grid-cols-3 gap-2">
          {DENOMINATIONS.filter((d) => d.kind === "billete").map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => add(d.value)}
              aria-label={`Billete de ${formatCurrency(d.value)}`}
              className="cursor-pointer active:scale-95 transition-transform"
            >
              <Cash value={d.value} kind="billete" />
            </button>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {DENOMINATIONS.filter((d) => d.kind === "moneda").map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => add(d.value)}
              aria-label={`Moneda de ${formatCurrency(d.value)}`}
              className="cursor-pointer rounded-full active:scale-95 transition-transform"
            >
              <Cash value={d.value} kind="moneda" />
            </button>
          ))}
        </div>

        {received.length > 0 && (
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => update(received.slice(0, -1))}>
              <Undo2 className="mr-1 h-5 w-5" /> Quitar el último
            </Button>
            <Button variant="outline" size="sm" onClick={() => update([])}>
              <RotateCcw className="mr-1 h-5 w-5" /> Empezar de nuevo
            </Button>
          </div>
        )}

        {/* Resultado: rojo si falta plata, verde si hay que devolver */}
        {paid > 0 && (
          <div
            data-result={missing > 0 ? "falta" : change === 0 ? "exacto" : "devolver"}
            className={cn(
              "relative rounded-xl border-2 p-3",
              missing > 0 ? "border-red-400 bg-red-50" : "border-green-500 bg-green-50",
            )}
          >
            {hasVoice && (
              <button
                type="button"
                onClick={() => sayResult(paid)}
                aria-label="Escuchar otra vez"
                className="absolute right-2 top-2 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-gray-800 shadow"
              >
                <Volume2 className="h-6 w-6" />
              </button>
            )}
            {missing > 0 ? (
              <p className="flex items-center justify-center gap-2 pr-10 text-lg font-semibold text-red-800">
                <CircleAlert className="h-7 w-7 shrink-0" aria-hidden="true" />
                Faltan <span className="font-num text-2xl">{formatCurrency(missing)}</span>
              </p>
            ) : change === 0 ? (
              <p className="flex items-center justify-center gap-2 pr-10 text-lg font-semibold text-green-800">
                <Check className="h-8 w-8 shrink-0" aria-hidden="true" />
                Pagó exacto. No hay que devolver.
              </p>
            ) : (
              <div className="space-y-3">
                <p className="flex items-center justify-center gap-2 pr-10 text-lg font-semibold text-green-900">
                  <ArrowLeftRight className="h-7 w-7 shrink-0" aria-hidden="true" />
                  Devuelva <span className="font-num text-3xl">{formatCurrency(change)}</span>
                </p>
                {leftover > 0 && (
                  <p className="text-center text-xs text-gray-600">
                    Los últimos {formatCurrency(leftover)} no se pueden dar en monedas: redondee.
                  </p>
                )}
                {options.length > 1 && (
                  <p className="text-center text-xs text-gray-600">
                    Toque la forma en que va a devolver{hasVoice ? " para escucharla" : ""}.
                  </p>
                )}
                {options.map((opt, i) => (
                  <button
                    key={i}
                    type="button"
                    data-option={i + 1}
                    aria-pressed={chosen === i}
                    aria-label={`${i === 0 ? "Forma más fácil" : `Forma ${i + 1}`}: ${optionChosenSpoken(opt)}`}
                    onClick={() => choose(i)}
                    className={cn(
                      "relative block w-full cursor-pointer space-y-1 rounded-lg p-2 text-left transition-colors",
                      chosen === i
                        ? "bg-white ring-2 ring-green-500"
                        : "bg-white/50 ring-1 ring-green-200 hover:bg-white",
                    )}
                  >
                    <span className="flex items-center gap-1 pr-9 text-xs font-medium text-gray-600">
                      {/* Puntos para contar la forma sin leer: ● ●● ●●● */}
                      <span aria-hidden="true" className="font-bold tracking-tighter text-green-700">
                        {"●".repeat(i + 1)}
                      </span>
                      {i === 0 ? "Forma más fácil" : `Si no tiene ese billete, forma ${i + 1}`}
                    </span>
                    {hasVoice && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full",
                          chosen === i ? "bg-green-600 text-white" : "bg-green-100 text-green-800",
                        )}
                      >
                        <Volume2 className="h-5 w-5" />
                      </span>
                    )}
                    <span className="flex flex-wrap items-center gap-2">
                      {opt.pieces.map((p) => (
                        <CashPile key={p.value} value={p.value} kind={p.kind} count={p.count} />
                      ))}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="h-14 rounded-xl text-base" onClick={onClose}>
            <X className="mr-1 h-6 w-6" aria-hidden="true" /> Cerrar
          </Button>
          <Button
            className="h-14 rounded-xl bg-brand text-base text-white hover:bg-brand-hover"
            disabled={missing > 0}
            onClick={onCharge}
          >
            <Check className="mr-1 h-6 w-6" aria-hidden="true" /> Cobrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
