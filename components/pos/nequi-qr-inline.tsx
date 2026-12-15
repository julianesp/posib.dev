"use client";

import Image from "next/image";
import { QrCode, X } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

/**
 * QR de pagos del tendero dentro del carrito del POS.
 *
 * Aparece apenas se pasa el primer producto por el lector, así el cliente ve
 * el QR de Nequi y el total que va sumando sin que el cajero tenga que elegir
 * "Nequi" y oprimir "Procesar venta". Al tocarlo se abre el QR grande con el
 * botón para confirmar el pago. El tendero lo puede ocultar si casi todos le
 * pagan en efectivo (se recuerda en este equipo).
 */
export function NequiQrInline({
  qrUrl,
  total,
  visible,
  onOpen,
  onToggle,
}: {
  qrUrl: string;
  total: number;
  visible: boolean;
  onOpen: () => void;
  onToggle: (visible: boolean) => void;
}) {
  if (!visible) {
    return (
      <button
        type="button"
        onClick={() => onToggle(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-brand/40 py-1.5 text-xs font-medium text-brand hover:bg-brand-light/60 cursor-pointer"
      >
        <QrCode className="h-4 w-4" />
        Mostrar QR de Nequi
      </button>
    );
  }

  return (
    <div className="relative flex items-center gap-3 rounded-lg border border-brand/40 bg-brand-light/40 p-2">
      <button
        type="button"
        onClick={onOpen}
        aria-label="Ver el QR de Nequi en grande para el cliente"
        className="shrink-0 cursor-pointer rounded-md bg-white p-1"
      >
        <Image
          src={qrUrl}
          alt="QR de Nequi para pagar"
          width={104}
          height={104}
          className="h-24 w-24 rounded object-contain"
        />
      </button>
      <div className="min-w-0 flex-1 space-y-1 pr-5">
        <p className="text-sm font-semibold text-brand">Paga con Nequi</p>
        <p className="text-xs text-gray-800">
          Escanea el código y paga{" "}
          <span className="font-num font-bold text-brand">
            {formatCurrency(total)}
          </span>
        </p>
        <button
          type="button"
          onClick={onOpen}
          className="text-xs font-semibold text-brand underline underline-offset-2 cursor-pointer"
        >
          Ver en grande y cobrar
        </button>
      </div>
      <button
        type="button"
        onClick={() => onToggle(false)}
        aria-label="Ocultar QR de Nequi"
        className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-md text-brand hover:bg-brand-light/60 cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
