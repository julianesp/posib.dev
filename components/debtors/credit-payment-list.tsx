'use client';

import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { CalendarCheck } from 'lucide-react';
import {
  CREDIT_PAYMENT_LABEL,
  paymentMethodLabel,
  type CreditPaymentEntry,
} from '@/lib/credit-payment-timeline';

/** "26 dic 2026, 3:44 p. m." con la hora del dispositivo */
export function formatPaymentDate(date: Date | null, withTime = true): string {
  if (!date) return 'Sin fecha';
  return format(date, withTime ? "d MMM yyyy, h:mm aaaa" : "d 'de' MMMM 'de' yyyy", { locale: es });
}

interface Props {
  entries: CreditPaymentEntry[];
  /** Título accesible de la lista, p. ej. "Pagos de la venta VTA-…" */
  label: string;
}

/**
 * Lista corta de pagos de una venta a crédito: fecha (y hora), tipo y monto.
 * En celular la fecha va arriba y el tipo con el monto abajo, para que no se corte.
 */
export function CreditPaymentList({ entries, label }: Props) {
  if (entries.length === 0) {
    return (
      <p className="text-sm text-gray-500">Todavía no ha abonado a esta venta.</p>
    );
  }

  return (
    <ul aria-label={label} className="space-y-1.5">
      {entries.map((entry) => {
        const isTotal = entry.kind === 'pago_total';
        const method = paymentMethodLabel(entry.method);
        return (
          <li
            key={entry.key}
            className="flex flex-col gap-0.5 rounded bg-gray-50 px-2 py-1.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3"
          >
            <span className="flex items-center gap-1.5 text-gray-700">
              <CalendarCheck className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
              {entry.date ? (
                <time dateTime={entry.date.toISOString()}>{formatPaymentDate(entry.date)}</time>
              ) : (
                <span className="italic text-gray-500">Sin fecha</span>
              )}
            </span>
            <span className="flex items-center justify-between gap-2 pl-[1.375rem] sm:justify-end sm:gap-3 sm:pl-0">
              <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-gray-600">
                <span
                  className={
                    isTotal
                      ? 'whitespace-nowrap rounded-full bg-brand px-2 py-0.5 font-semibold text-white'
                      : 'whitespace-nowrap rounded-full bg-brand-light px-2 py-0.5 font-semibold text-brand'
                  }
                >
                  {CREDIT_PAYMENT_LABEL[entry.kind]}
                </span>
                {method && <span>{method}</span>}
              </span>
              <span className="shrink-0 whitespace-nowrap font-semibold text-gray-900">
                ${entry.amount.toLocaleString('es-CO')}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
