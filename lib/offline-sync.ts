/**
 * Cómo se sube al servidor una venta que se hizo sin internet.
 *
 * Dos reglas para que la base de datos quede igual que en el mostrador:
 *  - client_sale_id: el id que le puso este equipo a la venta. Si la misma
 *    venta se reenvía (la conexión se cortó justo después de guardarla), el
 *    Worker la reconoce y no la duplica ni descuenta el stock dos veces.
 *  - sold_at: la hora en que se vendió, no la hora en que volvió el internet.
 *
 * allow_oversell: la venta ya ocurrió, así que se registra aunque el
 * inventario ya no alcance (otro equipo pudo vender lo mismo mientras tanto).
 */
import type { QueuedSale } from './offline-store';

export function buildSyncPayload(sale: QueuedSale): Record<string, unknown> {
  const payload = (sale.payload ?? {}) as Record<string, unknown>;
  return {
    ...payload,
    // Las ventas guardadas antes de este cambio no traen id ni fecha: se usan
    // el id local y la fecha en que se encolaron.
    client_sale_id: payload.client_sale_id ?? sale.localId,
    sold_at: payload.sold_at ?? new Date(sale.createdAt).toISOString(),
    allow_oversell: true,
  };
}

/** Id local de una venta sin internet (también es su client_sale_id). */
export function newOfflineSaleId(now = Date.now()): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `offline-${now}-${random}`;
}

/**
 * Corre la sincronización en una sola pestaña o ventana a la vez (Web Locks).
 * Si otra ya está subiendo ventas, esta no hace nada: así no se mandan las
 * mismas ventas dos veces en paralelo. Sin Web Locks corre igual (el Worker
 * igual descarta los duplicados).
 */
export async function runExclusiveSync(task: () => Promise<void>): Promise<void> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks?.request) {
    await task();
    return;
  }
  await locks.request('posib-sync-ventas', { ifAvailable: true }, async (lock) => {
    if (!lock) return; // otra ventana está sincronizando
    await task();
  });
}
