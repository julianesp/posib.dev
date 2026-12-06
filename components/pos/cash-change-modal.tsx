"use client";

// "¿Con cuánto paga?": ayuda para dar el cambio en efectivo, pensada para
// tenderos mayores a los que se les dificulta sumar y restar. Se tocan los
// billetes y monedas que entregó el cliente y aparece, en grande, cuánto
// devolver y 2 o 3 formas de darlo. Ver lib/cash-change.ts.

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { formatCurrency, cn } from "@/lib/utils";
import {
  DENOMINATIONS,
  changeOptions,
  quickPayments,
  splitChange,
  sumReceived,
  type CashKind,
} from "@/lib/cash-change";
import { RotateCcw, Undo2 } from "lucide-react";

/** "$20.000" → "20.000" para dibujar dentro del billete. */
const short = (v: number) => new Intl.NumberFormat("es-CO").format(v);

/** Billete (rectángulo) o moneda (círculo): la forma ayuda a reconocerlos. */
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
    return (
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-full border-2 border-gray-400 bg-gray-100 font-num font-bold text-gray-800",
          size === "sm" ? "h-10 w-10 text-[11px]" : "h-14 w-14 text-sm",
        )}
      >
        {short(value)}
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md border-2 border-brand/60 bg-brand-light font-num font-bold text-brand",
        size === "sm" ? "h-10 min-w-[4.5rem] px-1.5 text-sm" : "h-14 w-full text-lg",
      )}
    >
      ${short(value)}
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

  const paid = sumReceived(received);
  const change = paid - total;
  const { leftover } = splitChange(change);
  const options = change > 0 ? changeOptions(change) : [];
  const missing = paid > 0 && change < 0 ? -change : 0;

  const add = (v: number) => setReceived((r) => [...r, v]);

  return (
    <Dialog open={isOpen} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto p-4 sm:max-w-lg sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-xl">¿Con cuánto paga?</DialogTitle>
          <DialogDescription>
            Toque los billetes y monedas que le dio el cliente.
          </DialogDescription>
        </DialogHeader>

        {/* Total y lo recibido */}
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-gray-50 p-2">
            <p className="text-xs text-gray-600">Total a cobrar</p>
            <p className="font-num text-2xl font-bold">{formatCurrency(total)}</p>
          </div>
          <div className="rounded-xl bg-gray-50 p-2">
            <p className="text-xs text-gray-600">Le dieron</p>
            <p className="font-num text-2xl font-bold">{formatCurrency(paid)}</p>
          </div>
        </div>

        {/* Atajos: "pagó con un billete de..." */}
        {received.length === 0 && (
          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setReceived([total])}
              className="rounded-full border border-brand/50 px-3 py-1.5 text-sm font-medium text-brand cursor-pointer"
            >
              Pagó exacto
            </button>
            {quickPayments(total).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setReceived([v])}
                className="rounded-full border border-brand/50 px-3 py-1.5 font-num text-sm font-medium text-brand cursor-pointer"
              >
                {formatCurrency(v)}
              </button>
            ))}
          </div>
        )}

        {/* Billetes y monedas para tocar */}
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
              className="cursor-pointer active:scale-95 transition-transform"
            >
              <Cash value={d.value} kind="moneda" />
            </button>
          ))}
        </div>

        {received.length > 0 && (
          <div className="flex justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setReceived((r) => r.slice(0, -1))}>
              <Undo2 className="mr-1 h-4 w-4" /> Quitar el último
            </Button>
            <Button variant="outline" size="sm" onClick={() => setReceived([])}>
              <RotateCcw className="mr-1 h-4 w-4" /> Empezar de nuevo
            </Button>
          </div>
        )}

        {/* Resultado */}
        {paid > 0 && (
          <div className="rounded-xl border-2 border-brand/40 p-3">
            {missing > 0 ? (
              <p className="text-center text-lg font-semibold">
                Faltan <span className="font-num text-2xl text-brand">{formatCurrency(missing)}</span>
              </p>
            ) : change === 0 ? (
              <p className="text-center text-lg font-semibold">Pagó exacto. No hay que devolver.</p>
            ) : (
              <div className="space-y-3">
                <p className="text-center text-lg font-semibold">
                  Devuelva <span className="font-num text-3xl text-brand">{formatCurrency(change)}</span>
                </p>
                {leftover > 0 && (
                  <p className="text-center text-xs text-gray-600">
                    Los últimos {formatCurrency(leftover)} no se pueden dar en monedas: redondee.
                  </p>
                )}
                {options.map((opt, i) => (
                  <div key={i} className="space-y-1">
                    <p className="text-xs font-medium text-gray-600">
                      {i === 0 ? "Forma más fácil" : `Si no tiene ese billete, forma ${i + 1}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {opt.pieces.map((p) => (
                        <span key={p.value} className="inline-flex items-center gap-1">
                          {p.count > 1 && <span className="font-num text-sm font-bold">{p.count} ×</span>}
                          <Cash value={p.value} kind={p.kind} size="sm" />
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" className="h-14 rounded-xl text-base" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            className="h-14 rounded-xl bg-brand text-base text-white hover:bg-brand-hover"
            disabled={missing > 0}
            onClick={onCharge}
          >
            Cobrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
