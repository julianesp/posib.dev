import {
  armarRegistroSincronizado,
  etiquetaMetodoPago,
  resumirVentasSincronizadas,
} from '../offline-sales-report';
import type { QueuedSale } from '../offline-store';

const base = { tenantId: 't1', createdAt: 1_700_000_000_000 };

describe('armarRegistroSincronizado', () => {
  it('usa el resumen guardado al vender (con nombres)', () => {
    const venta: QueuedSale = {
      ...base,
      localId: 'offline-1',
      payload: { total: 1, items: [] },
      summary: {
        paymentMethod: 'efectivo',
        total: 7000,
        items: [{ name: 'Arroz Diana 500 g', quantity: 2, unitPrice: 3500, subtotal: 7000 }],
      },
    };
    const r = armarRegistroSincronizado(venta);
    expect(r.total).toBe(7000);
    expect(r.paymentMethod).toBe('efectivo');
    expect(r.items).toEqual([
      { name: 'Arroz Diana 500 g', quantity: 2, unitPrice: 3500, subtotal: 7000 },
    ]);
  });

  it('en ventas viejas (sin resumen) busca los nombres en el catálogo local', () => {
    const venta: QueuedSale = {
      ...base,
      localId: 'offline-2',
      payload: {
        total: 16000,
        payment_method: 'nequi',
        items: [
          { product_id: 'p1', quantity: 1, unit_price: 12500, subtotal: 12500 },
          { product_id: 'p2', quantity: 1, unit_price: 3500, subtotal: 3500 },
        ],
      },
    };
    const r = armarRegistroSincronizado(venta, new Map([['p1', 'Aceite Girasol 1 L']]));
    expect(r.items.map((i) => i.name)).toEqual(['Aceite Girasol 1 L', 'Producto']);
    expect(r.total).toBe(16000);
    expect(r.paymentMethod).toBe('nequi');
  });

  it('calcula el subtotal y el total si el payload no los trae', () => {
    const venta: QueuedSale = {
      ...base,
      localId: 'offline-3',
      payload: { items: [{ product_id: 'p1', quantity: 3, unit_price: 1000 }] },
    };
    const r = armarRegistroSincronizado(venta, new Map([['p1', 'Sal']]));
    expect(r.items[0].subtotal).toBe(3000);
    expect(r.total).toBe(3000);
  });

  it('no se rompe con un payload vacío', () => {
    const r = armarRegistroSincronizado({ ...base, localId: 'x', payload: null });
    expect(r.items).toEqual([]);
    expect(r.total).toBe(0);
  });
});

describe('resumirVentasSincronizadas', () => {
  it('suma ventas, líneas, unidades y total', () => {
    const resumen = resumirVentasSincronizadas([
      {
        localId: 'a', createdAt: 1, paymentMethod: 'efectivo', total: 7000,
        items: [{ name: 'A', quantity: 2, unitPrice: 3500, subtotal: 7000 }],
      },
      {
        localId: 'b', createdAt: 2, paymentMethod: 'nequi', total: 16000,
        items: [
          { name: 'B', quantity: 1, unitPrice: 12500, subtotal: 12500 },
          { name: 'C', quantity: 1, unitPrice: 3500, subtotal: 3500 },
        ],
      },
    ]);
    expect(resumen).toEqual({ sales: 2, lines: 3, units: 4, total: 23000 });
  });
});

describe('etiquetaMetodoPago', () => {
  it('traduce los métodos conocidos y deja pasar los demás', () => {
    expect(etiquetaMetodoPago('credito')).toBe('Crédito (fiado)');
    expect(etiquetaMetodoPago('cripto')).toBe('cripto');
    expect(etiquetaMetodoPago('')).toBe('Sin dato');
  });
});
