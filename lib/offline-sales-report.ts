// Lista de las ventas que se hicieron sin conexión en ESTE equipo (celular o
// computador) y que se acaban de subir a posib cuando volvió el internet.
//
// Cada equipo guarda su propia cola de ventas offline, así que cada uno
// muestra la lista de lo que vendió él mismo. Todo lo de este archivo es puro
// (sin red ni IndexedDB) para poder probarlo fácil.

import type { QueuedSale } from './offline-store';

export interface SyncedSaleItem {
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface SyncedSaleRecord {
  localId: string;
  /** Cuándo se registró la venta en el equipo (ms desde epoch). */
  createdAt: number;
  paymentMethod: string;
  total: number;
  items: SyncedSaleItem[];
}

export interface SyncedSalesSummary {
  sales: number;
  /** Líneas de producto (cada producto de cada venta). */
  lines: number;
  /** Unidades vendidas en total. */
  units: number;
  total: number;
}

interface PayloadItem {
  product_id?: string;
  quantity?: number;
  unit_price?: number;
  subtotal?: number;
}

interface PayloadShape {
  total?: number;
  payment_method?: string;
  items?: PayloadItem[];
}

const NOMBRE_DESCONOCIDO = 'Producto';

const METODOS_DE_PAGO: Record<string, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
  nequi: 'Nequi',
  credito: 'Crédito (fiado)',
};

/** Texto legible del método de pago. Si no lo conoce, lo devuelve tal cual. */
export function etiquetaMetodoPago(metodo: string | undefined): string {
  if (!metodo) return 'Sin dato';
  return METODOS_DE_PAGO[metodo] ?? metodo;
}

/**
 * Convierte una venta de la cola en un registro listo para mostrar.
 *
 * Usa el resumen guardado al vender (trae los nombres). Si la venta es de
 * antes de que existiera el resumen, arma la lista con el payload y busca el
 * nombre de cada producto en `nombresPorId` (copia local del catálogo).
 */
export function armarRegistroSincronizado(
  venta: QueuedSale,
  nombresPorId: ReadonlyMap<string, string> = new Map(),
): SyncedSaleRecord {
  const payload = (venta.payload ?? {}) as PayloadShape;

  if (venta.summary && venta.summary.items.length > 0) {
    return {
      localId: venta.localId,
      createdAt: venta.createdAt,
      paymentMethod: venta.summary.paymentMethod,
      total: venta.summary.total,
      items: venta.summary.items.map((i) => ({ ...i })),
    };
  }

  const items: SyncedSaleItem[] = (payload.items ?? []).map((i) => {
    const quantity = Number(i.quantity) || 0;
    const unitPrice = Number(i.unit_price) || 0;
    return {
      name: (i.product_id && nombresPorId.get(i.product_id)) || NOMBRE_DESCONOCIDO,
      quantity,
      unitPrice,
      subtotal: Number(i.subtotal) || quantity * unitPrice,
    };
  });

  return {
    localId: venta.localId,
    createdAt: venta.createdAt,
    paymentMethod: payload.payment_method ?? '',
    total: Number(payload.total) || items.reduce((s, i) => s + i.subtotal, 0),
    items,
  };
}

/** Totales de todas las ventas sincronizadas, para el encabezado del listado. */
export function resumirVentasSincronizadas(
  registros: readonly SyncedSaleRecord[],
): SyncedSalesSummary {
  return registros.reduce<SyncedSalesSummary>(
    (acc, r) => ({
      sales: acc.sales + 1,
      lines: acc.lines + r.items.length,
      units: acc.units + r.items.reduce((s, i) => s + i.quantity, 0),
      total: acc.total + r.total,
    }),
    { sales: 0, lines: 0, units: 0, total: 0 },
  );
}

/** Evento que avisa a la interfaz que se subieron ventas hechas sin conexión. */
export const OFFLINE_SYNCED_EVENT = 'posib-offline-sales-synced';

export interface OfflineSyncedDetail {
  records: SyncedSaleRecord[];
  /** Ventas que siguen en cola (no se pudieron subir). */
  pending: number;
}
