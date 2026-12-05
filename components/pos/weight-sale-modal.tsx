"use client";

// Venta por peso en el POS (verdulería / fruver). El tendero pesa y escribe el
// peso, o el cliente pide "deme $2.000 de tomate" y el sistema calcula el peso.
// Teclado grande en pantalla para usarlo con el dedo. Ver lib/weight.ts.

import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Product } from "@/lib/types";
import { formatCurrency, cn } from "@/lib/utils";
import {
  QUICK_AMOUNTS,
  formatWeight,
  lineAmount,
  parseDecimalInput,
  quickWeights,
  roundWeight,
  weightForAmount,
  weightUnitName,
  weightUnitOf,
} from "@/lib/weight";
import { Delete, Scale, Banknote } from "lucide-react";

type Mode = "weight" | "amount";

interface WeightSaleModalProps {
  product: Product | null;
  isOpen: boolean;
  /** Precio por kg/lb a cobrar (ya con oferta si la hay). */
  pricePerUnit: number;
  /** Peso ya en el carrito, para editarlo. */
  initialWeight?: number;
  /** Stock disponible en kg/lb (Infinity si no controla inventario). */
  availableStock: number;
  onClose: () => void;
  onConfirm: (weight: number) => void;
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "del"];

export function WeightSaleModal({
  product,
  isOpen,
  pricePerUnit,
  initialWeight,
  availableStock,
  onClose,
  onConfirm,
}: WeightSaleModalProps) {
  // Se monta de nuevo por cada producto (key en el POS): arranca limpio.
  const [mode, setMode] = useState<Mode>("weight");
  const [text, setText] = useState(() =>
    initialWeight ? String(initialWeight).replace(".", ",") : "",
  );

  if (!product) return null;
  const unit = weightUnitOf(product);

  const value = parseDecimalInput(text);
  const weight =
    mode === "weight"
      ? Number.isFinite(value) ? roundWeight(value) : 0
      : Number.isFinite(value) ? weightForAmount(value, pricePerUnit) : 0;
  const total = weight > 0 ? lineAmount(pricePerUnit, weight) : 0;
  const tooMuch = weight > availableStock;
  const canConfirm = weight > 0 && !tooMuch;

  const press = (key: string) => {
    if (key === "del") return setText((t) => t.slice(0, -1));
    if (key === ",") {
      if (mode === "amount") return; // los pesos colombianos no llevan decimales
      return setText((t) => (t.includes(",") ? t : (t || "0") + ","));
    }
    setText((t) => {
      const next = t + key;
      // Máximo 3 decimales en peso y 7 cifras en valor
      if (mode === "weight" && /,\d{4,}$/.test(next)) return t;
      if (mode === "amount" && next.length > 7) return t;
      return next === "00" ? "0" : next;
    });
  };

  const confirm = () => {
    if (canConfirm) onConfirm(weight);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (/^[0-9]$/.test(e.key)) press(e.key);
    else if (e.key === "," || e.key === ".") press(",");
    else if (e.key === "Backspace") press("del");
    else if (e.key === "Enter") {
      e.preventDefault();
      confirm();
    } else return;
    e.preventDefault();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md p-4 sm:p-6" onKeyDown={onKeyDown}>
        <DialogHeader>
          <DialogTitle className="text-xl">{product.name}</DialogTitle>
          <DialogDescription>
            {formatCurrency(pricePerUnit)} el {weightUnitName(unit)}
          </DialogDescription>
        </DialogHeader>

        {/* Por peso / por valor */}
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "weight", label: `Por ${weightUnitName(unit)}`, Icon: Scale },
              { id: "amount", label: "Por valor ($)", Icon: Banknote },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setText("");
              }}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg border-2 py-2.5 text-sm font-semibold cursor-pointer",
                mode === id ? "border-brand bg-brand text-white" : "border-gray-300 bg-white text-gray-800",
              )}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Lo escrito + resultado */}
        <div className="rounded-xl border-2 border-gray-200 bg-gray-50 p-3 text-center">
          <p className="font-num text-4xl font-bold text-gray-900 min-h-[2.75rem]">
            {mode === "amount" && "$"}
            {text || <span className="text-gray-400">0</span>}
            <span className="ml-1 text-xl text-gray-600">{mode === "weight" ? unit : ""}</span>
          </p>
          <p className={cn("mt-1 text-base", tooMuch ? "text-red-600 font-semibold" : "text-gray-700")}>
            {tooMuch
              ? `Solo hay ${formatWeight(Math.max(0, availableStock), unit)}`
              : weight > 0
                ? mode === "weight"
                  ? <>Total: <strong className="font-num">{formatCurrency(total)}</strong></>
                  : <>Pese <strong className="font-num">{formatWeight(weight, unit)}</strong></>
                : mode === "weight"
                  ? `Escriba lo que marca la báscula`
                  : `¿Cuánto le pidió el cliente?`}
          </p>
        </div>

        {/* Atajos */}
        <div className="flex flex-wrap gap-2 justify-center">
          {mode === "weight"
            ? quickWeights(unit).map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setText(String(q.value).replace(".", ","))}
                  className="rounded-full border border-brand/50 bg-brand-light/40 px-3 py-1.5 text-sm font-medium text-brand cursor-pointer"
                >
                  {q.label}
                </button>
              ))
            : QUICK_AMOUNTS.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setText(String(a))}
                  className="rounded-full border border-brand/50 bg-brand-light/40 px-3 py-1.5 text-sm font-medium text-brand cursor-pointer font-num"
                >
                  {formatCurrency(a)}
                </button>
              ))}
        </div>

        {/* Teclado */}
        <div className="grid grid-cols-3 gap-2">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              disabled={k === "," && mode === "amount"}
              aria-label={k === "del" ? "Borrar" : k === "," ? "Coma decimal" : k}
              className="flex h-14 items-center justify-center rounded-lg border border-gray-300 bg-white text-2xl font-semibold font-num text-gray-900 active:bg-gray-100 disabled:opacity-30 cursor-pointer"
            >
              {k === "del" ? <Delete className="h-6 w-6" /> : k}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="h-12" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            className="h-12 bg-brand hover:bg-brand-hover text-base"
            disabled={!canConfirm}
            onClick={confirm}
          >
            {initialWeight ? "Cambiar" : "Agregar"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
