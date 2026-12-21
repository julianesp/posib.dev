/**
 * Reglas de las ventas que se hicieron sin internet y se suben después.
 *
 * El equipo donde se vendió le pone a cada venta un id propio
 * (client_sale_id). Si la misma venta llega dos veces (se cortó la conexión
 * después de guardarla y el POS la reenvía), el Worker devuelve la que ya
 * existe en vez de crear otra.
 */

/** Ids que acepta el Worker: letras, números, guiones; nada raro ni muy largo. */
const CLIENT_SALE_ID_RE = /^[A-Za-z0-9_-]{8,100}$/;

export function parseClientSaleId(value: unknown): string | null {
  return typeof value === 'string' && CLIENT_SALE_ID_RE.test(value) ? value : null;
}

/** Una venta sin internet puede subirse hasta 30 días después (lo que dura la copia local). */
export const MAX_OFFLINE_AGE_MS = 30 * 24 * 60 * 60 * 1000;
/** Tolerancia para relojes de computador un poco adelantados. */
const FUTURE_TOLERANCE_MS = 10 * 60 * 1000;

/**
 * Fecha con la que se registra una venta sincronizada: la hora en que se vendió
 * en el mostrador (sold_at), no la hora en que volvió el internet. Así los
 * reportes del día y la caja cuadran. Si la fecha no es creíble se usa `now`.
 */
export function resolveSoldAt(value: unknown, now: Date): Date {
  if (typeof value !== 'string') return now;
  const sold = new Date(value);
  const t = sold.getTime();
  if (!Number.isFinite(t)) return now;
  if (t > now.getTime() + FUTURE_TOLERANCE_MS) return now;
  if (t < now.getTime() - MAX_OFFLINE_AGE_MS) return now;
  return t > now.getTime() ? now : sold;
}
