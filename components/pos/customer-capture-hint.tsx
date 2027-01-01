'use client';

import { useState } from 'react';
import { UserPlus, X } from 'lucide-react';

const DISMISS_KEY = 'posib-customer-hint-dismissed';

/** Fecha local YYYY-MM-DD: "Hoy no" esconde el aviso hasta mañana. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function wasDismissedToday(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === today();
  } catch {
    return false;
  }
}

/**
 * Aviso en el punto de venta cuando hay productos en el carrito y la venta no
 * tiene cliente. Guardar cada venta con su cliente (y su celular) es lo que
 * deja saber quién dejó de venir y escribirle por WhatsApp.
 */
export function CustomerCaptureHint({ onPick }: { onPick: () => void }) {
  const [hidden, setHidden] = useState(wasDismissedToday);
  if (hidden) return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, today());
    } catch {
      /* sin localStorage */
    }
  };

  return (
    <div
      role="note"
      className="mt-2 flex items-start gap-2 rounded-lg border border-brand/30 bg-brand-light/60 p-2.5 text-sm"
    >
      <UserPlus className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-gray-900">¿Estás guardando las ventas con cada cliente?</p>
        <p className="text-gray-700">
          Empieza ya para retener este cliente. Pídele su celular y, si deja de venir, le escribes por
          WhatsApp.
        </p>
        <button
          type="button"
          onClick={onPick}
          className="mt-1.5 rounded-md bg-brand px-3 py-1 text-xs font-semibold text-white hover:bg-brand-hover"
        >
          Elegir cliente
        </button>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Hoy no mostrar este aviso"
        title="Hoy no"
        className="-m-1 rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-800"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
