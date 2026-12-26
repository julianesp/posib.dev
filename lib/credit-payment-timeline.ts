/**
 * Línea de tiempo de los pagos de una venta a crédito (fiado).
 *
 * Cada abono queda guardado en credit_payments con su fecha (created_at). Lo que
 * el cliente pagó al momento de fiar (cuota inicial) no tiene fila propia: se ve
 * como la diferencia entre lo pagado de la venta y la suma de sus abonos, y se
 * muestra con la fecha de la venta.
 */

export type CreditPaymentKind = 'abono' | 'pago_total' | 'al_fiar';

export interface CreditPaymentEntry {
  key: string;
  kind: CreditPaymentKind;
  amount: number;
  /** null si el registro no trae una fecha legible */
  date: Date | null;
  method?: string;
}

interface SaleLike {
  id: string;
  total: number;
  amount_paid?: number | null;
  amount_pending?: number | null;
  payment_status?: string | null;
  created_at?: string | null;
}

interface PaymentLike {
  id?: string;
  sale_id: string;
  amount: number;
  payment_method?: string;
  created_at?: string | null;
}

/**
 * D1 guarda fechas como ISO ("2026-12-26T20:44:00.000Z") o, en filas viejas,
 * como datetime('now') de SQLite ("2026-12-26 20:44:00", en UTC sin zona).
 */
export function parseDbDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  let text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)) {
    text = text.replace(' ', 'T') + 'Z';
  }
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Agrupa los abonos de un cliente por venta. */
export function groupPaymentsBySale<T extends PaymentLike>(payments: T[]): Record<string, T[]> {
  const groups: Record<string, T[]> = {};
  for (const payment of payments || []) {
    if (!payment?.sale_id) continue;
    if (!groups[payment.sale_id]) groups[payment.sale_id] = [];
    groups[payment.sale_id].push(payment);
  }
  return groups;
}

const TOLERANCE = 0.5;

/** Pagos de una venta, del más viejo al más nuevo. */
export function buildCreditPaymentTimeline(
  sale: SaleLike,
  payments: PaymentLike[] = []
): CreditPaymentEntry[] {
  const own = payments
    .filter((p) => p.sale_id === sale.id && Number(p.amount) > 0)
    .map((p, index) => ({ p, index, date: parseDbDate(p.created_at) }))
    .sort((a, b) => {
      // Sin fecha al final, conservando el orden en que llegaron
      if (a.date && b.date) return a.date.getTime() - b.date.getTime() || a.index - b.index;
      if (a.date) return -1;
      if (b.date) return 1;
      return a.index - b.index;
    });

  const entries: CreditPaymentEntry[] = [];

  const paidOnSale = Number(sale.amount_paid || 0);
  const sumAbonos = own.reduce((sum, { p }) => sum + Number(p.amount), 0);
  const initial = paidOnSale - sumAbonos;
  if (initial > TOLERANCE) {
    entries.push({
      key: `${sale.id}-al-fiar`,
      kind: 'al_fiar',
      amount: Math.round(initial * 100) / 100,
      date: parseDbDate(sale.created_at),
    });
  }

  for (const { p, index, date } of own) {
    entries.push({
      key: p.id || `${sale.id}-${index}`,
      kind: 'abono',
      amount: Number(p.amount),
      date,
      method: p.payment_method,
    });
  }

  // El pago que dejó la venta en cero es el "pago total"
  const pending = sale.amount_pending ?? sale.total - paidOnSale;
  const fullyPaid = sale.payment_status === 'pagado' || pending <= TOLERANCE;
  if (fullyPaid && entries.length > 0) {
    const last = entries[entries.length - 1];
    if (last.kind === 'abono') last.kind = 'pago_total';
  }

  return entries;
}

/** Fecha del pago con el que el cliente terminó de pagar la venta. */
export function paidOffDate(entries: CreditPaymentEntry[]): Date | null {
  const last = entries[entries.length - 1];
  return last && last.kind === 'pago_total' ? last.date : null;
}

export const CREDIT_PAYMENT_LABEL: Record<CreditPaymentKind, string> = {
  abono: 'Abono',
  pago_total: 'Pago total',
  al_fiar: 'Pagó al fiar',
};

const METHOD_LABEL: Record<string, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
};

export function paymentMethodLabel(method?: string): string {
  if (!method) return '';
  return METHOD_LABEL[method] || method.charAt(0).toUpperCase() + method.slice(1);
}
