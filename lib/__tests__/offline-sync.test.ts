/**
 * @jest-environment jsdom
 */
import { buildSyncPayload, newOfflineSaleId, runExclusiveSync } from '../offline-sync';
import type { QueuedSale } from '../offline-store';

const createdAt = Date.UTC(2026, 11, 20, 18, 30);

describe('buildSyncPayload', () => {
  it('manda el id local como client_sale_id y la hora real de la venta', () => {
    const sale: QueuedSale = {
      localId: 'offline-1-abc',
      tenantId: 't1',
      createdAt,
      payload: { total: 5000, payment_method: 'efectivo', items: [] },
    };
    expect(buildSyncPayload(sale)).toEqual({
      total: 5000,
      payment_method: 'efectivo',
      items: [],
      client_sale_id: 'offline-1-abc',
      sold_at: '2026-12-20T18:30:00.000Z',
      allow_oversell: true,
    });
  });

  it('respeta el id y la fecha que ya traía la venta', () => {
    const sale: QueuedSale = {
      localId: 'offline-1-abc',
      tenantId: 't1',
      createdAt,
      payload: { total: 1, client_sale_id: 'offline-2-xyz', sold_at: '2026-12-19T10:00:00.000Z' },
    };
    const p = buildSyncPayload(sale);
    expect(p.client_sale_id).toBe('offline-2-xyz');
    expect(p.sold_at).toBe('2026-12-19T10:00:00.000Z');
  });
});

describe('newOfflineSaleId', () => {
  it('cumple el formato que acepta el servidor y no se repite', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newOfflineSaleId(createdAt)));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  });
});

describe('runExclusiveSync', () => {
  const original = (globalThis.navigator as Navigator | undefined)?.locks;
  afterEach(() => {
    Object.defineProperty(globalThis.navigator, 'locks', { value: original, configurable: true });
  });

  it('sin Web Locks corre la tarea igual', async () => {
    Object.defineProperty(globalThis.navigator, 'locks', { value: undefined, configurable: true });
    const task = jest.fn().mockResolvedValue(undefined);
    await runExclusiveSync(task);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('si otra ventana tiene el candado, no sube nada', async () => {
    const request = jest.fn((_name: string, _opts: unknown, cb: (lock: unknown) => Promise<void>) => cb(null));
    Object.defineProperty(globalThis.navigator, 'locks', { value: { request }, configurable: true });
    const task = jest.fn().mockResolvedValue(undefined);
    await runExclusiveSync(task);
    expect(request).toHaveBeenCalledWith('posib-sync-ventas', { ifAvailable: true }, expect.any(Function));
    expect(task).not.toHaveBeenCalled();
  });
});
