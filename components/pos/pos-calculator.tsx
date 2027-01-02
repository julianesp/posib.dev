"use client";

import { useEffect, useRef, useState } from "react";
import { recordTool } from "@/lib/usage";
import { Calculator, Delete, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  INITIAL_CALC,
  OP_SYMBOL,
  applyCalcKey,
  formatCalcNumber,
  keyFromKeyboard,
  type CalcKey,
  type CalcOp,
  type CalcState,
} from "@/lib/calculator";

/**
 * Lugar en la columna de botones redondos del carrito (a la derecha de la
 * tarjeta): 1 = debajo del "+", 2 = debajo del candado de la caja,
 * 3 = debajo de "¿Con cuánto paga?". Las clases van escritas completas para
 * que Tailwind las encuentre.
 */
export type CalculatorSlot = 1 | 2 | 3;

const BUTTON_TOP: Record<CalculatorSlot, string> = {
  1: "top-9",
  2: "top-[5.125rem]",
  3: "top-[8rem]",
};
const BUTTON_TOP_LG: Record<CalculatorSlot, string> = {
  1: "lg:top-9",
  2: "lg:top-[5.125rem]",
  3: "lg:top-[8rem]",
};
const PANEL_TOP: Record<CalculatorSlot, string> = {
  1: "top-[5rem]",
  2: "top-[7.875rem]",
  3: "top-[10.75rem]",
};
const PANEL_TOP_LG: Record<CalculatorSlot, string> = {
  1: "lg:top-[5rem]",
  2: "lg:top-[7.875rem]",
  3: "lg:top-[10.75rem]",
};

type Pad =
  | { label: string; aria: string; key: CalcKey; kind: "num" | "op" | "fn" | "eq"; className?: string }
  | { label: "back"; aria: string; key: CalcKey; kind: "fn"; className?: string };

const op = (o: CalcOp, aria: string): Pad => ({
  label: OP_SYMBOL[o],
  aria,
  key: { type: "op", op: o },
  kind: "op",
});
const num = (d: string): Pad => ({ label: d, aria: d, key: { type: "digit", digit: d }, kind: "num" });

// Cuadrícula de 4 columnas; "=" ocupa dos filas a la derecha.
const PADS: Pad[] = [
  { label: "C", aria: "Borrar todo", key: { type: "clear" }, kind: "fn" },
  { label: "back", aria: "Borrar el último número", key: { type: "backspace" }, kind: "fn" },
  op("/", "Dividido entre"),
  op("*", "Por"),
  num("7"),
  num("8"),
  num("9"),
  op("-", "Menos"),
  num("4"),
  num("5"),
  num("6"),
  op("+", "Más"),
  num("1"),
  num("2"),
  num("3"),
  { label: "=", aria: "Igual", key: { type: "equals" }, kind: "eq", className: "row-span-2" },
  num("0"),
  { label: "000", aria: "Tres ceros", key: { type: "triple-zero" }, kind: "num" },
  { label: ",", aria: "Coma decimal", key: { type: "decimal" }, kind: "num" },
];

export function PosCalculator({
  slot,
  lgSlot = slot,
}: {
  slot: CalculatorSlot;
  /** Lugar en pantallas grandes (≥1024px), donde también se ve "¿Con cuánto paga?". */
  lgSlot?: CalculatorSlot;
}) {
  const [open, setOpen] = useState(false);
  const [calc, setCalc] = useState<CalcState>(INITIAL_CALC);
  const panelRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Se cierra al tocar afuera o con Escape; la cuenta se guarda hasta borrarla.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    // Al abrir, el teclado escribe en la calculadora (y no en el buscador).
    panelRef.current?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  const press = (key: CalcKey) => setCalc((s) => applyCalcKey(s, key));

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape") {
      // Que no cierre también el carrito en el celular.
      e.stopPropagation();
      close();
      return;
    }
    const key = keyFromKeyboard(e.key);
    if (!key) return;
    // Enter con un botón enfocado haría clic en él además de "=".
    e.preventDefault();
    e.stopPropagation();
    press(key);
  };

  const value = calc.error ?? formatCalcNumber(calc.display);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          if (!open) recordTool("calculadora");
          setOpen(!open);
        }}
        aria-expanded={open}
        aria-controls="pos-calculator"
        aria-label="Calculadora"
        title="Calculadora"
        className={cn(
          "absolute -right-2.5 z-10 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-brand text-white shadow-md ring-2 ring-white transition-transform hover:scale-110 hover:bg-brand-hover",
          BUTTON_TOP[slot],
          BUTTON_TOP_LG[lgSlot],
        )}
      >
        <Calculator className="h-5 w-5" />
      </button>
      {open && (
        <div
          ref={panelRef}
          id="pos-calculator"
          role="dialog"
          aria-label="Calculadora"
          tabIndex={-1}
          onKeyDown={onKeyDown}
          className={cn(
            "absolute right-[1.125rem] z-30 w-[min(16rem,calc(100%-1.75rem))] rounded-xl border border-gray-200 bg-white p-2.5 shadow-lg outline-none",
            PANEL_TOP[slot],
            PANEL_TOP_LG[lgSlot],
          )}
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
              <Calculator className="h-4 w-4 text-brand" />
              Calculadora
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="Cerrar la calculadora"
              title="Cerrar"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-2 rounded-lg bg-gray-50 px-3 py-2 text-right">
            <p className="min-h-[1.25rem] truncate text-xs text-gray-600" aria-hidden="true">
              {calc.expr}
            </p>
            <p
              role="status"
              aria-live="polite"
              className={cn(
                "truncate font-semibold tabular-nums",
                calc.error ? "text-sm text-red-600" : "text-2xl text-gray-900",
              )}
              title={value}
            >
              {value}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {PADS.map((pad) => (
              <button
                key={pad.aria}
                type="button"
                onClick={() => press(pad.key)}
                aria-label={pad.aria}
                className={cn(
                  "flex min-h-11 cursor-pointer touch-manipulation select-none items-center justify-center rounded-lg text-lg font-semibold transition-colors active:scale-95 motion-reduce:active:scale-100",
                  pad.kind === "num" && "border border-gray-200 bg-white text-gray-900 hover:bg-gray-100",
                  pad.kind === "op" && "bg-brand-light text-brand hover:bg-brand/20",
                  pad.kind === "fn" && "bg-gray-100 text-gray-800 hover:bg-gray-200",
                  pad.kind === "eq" && "bg-brand text-white hover:bg-brand-hover",
                  pad.label === "000" && "text-base",
                  pad.className,
                )}
              >
                {pad.label === "back" ? <Delete className="h-5 w-5" /> : pad.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
