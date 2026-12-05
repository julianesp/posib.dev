/**
 * Merma (/api/product-losses, migración 038) y venta por peso: descuenta el
 * stock con decimales, congela el costo y se puede deshacer. Una tienda no
 * puede registrar merma sobre productos de otra.
 */
import { Hono } from 'hono';
import lossRoutes from '../../cloudflare-migration/src/routes/product-losses';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;

const call = async (method: string, url: string, body?: unknown, tenantId = 't_fruver') => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: tenantId } as never);
    c.set('clerkUserId' as never, 'clerk_dueno' as never);
    await next();
  });
  app.route('/api/product-losses', lossRoutes);
  const res = await app.request(
    url,
    { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
    { DB: db }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
};

const stockOf = async (id: string) =>
  (await db.prepare('SELECT stock FROM products WHERE id = ?').bind(id).first<{ stock: number }>())!.stock;

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  const now = new Date().toISOString();
  for (const id of ['t_fruver', 't_otra']) {
    db.insert('user_profiles', { id, clerk_user_id: `clerk_${id}`, email: `${id}@tienda.co`, full_name: 'Tendero', role: 'admin', subscription_status: 'active' });
  }
  db.insert('products', {
    id: 'tomate', tenant_id: 't_fruver', name: 'Tomate chonto', cost_price: 2000, sale_price: 3300,
    stock: 20.5, min_stock: 2, sold_by_weight: 1, weight_unit: 'kg', created_at: now, updated_at: now,
  });
  db.insert('products', {
    id: 'ajeno', tenant_id: 't_otra', name: 'Papa', cost_price: 1000, sale_price: 1800,
    stock: 10, min_stock: 0, created_at: now, updated_at: now,
  });
});

describe('merma', () => {
  it('descuenta stock con decimales y congela el costo', async () => {
    const res = await call('POST', '/api/product-losses', { product_id: 'tomate', quantity: 1.25, reason: 'Se pudrió' });
    expect(res.status).toBe(201);
    expect(res.json.data.total_cost).toBe(2500);
    expect(await stockOf('tomate')).toBeCloseTo(19.25);

    const list = await call('GET', '/api/product-losses?days=30');
    expect(list.json.data.total_cost).toBe(2500);
    expect(list.json.data.losses).toHaveLength(1);
  });

  it('deshacer devuelve el stock', async () => {
    const res = await call('POST', '/api/product-losses', { product_id: 'tomate', quantity: 2 });
    await call('DELETE', `/api/product-losses/${res.json.data.id}`);
    expect(await stockOf('tomate')).toBeCloseTo(20.5);
    expect((await call('GET', '/api/product-losses')).json.data.losses).toHaveLength(0);
  });

  it('rechaza cantidades inválidas y productos de otra tienda', async () => {
    expect((await call('POST', '/api/product-losses', { product_id: 'tomate', quantity: 0 })).status).toBe(400);
    expect((await call('POST', '/api/product-losses', { product_id: 'ajeno', quantity: 1 })).status).toBe(404);
    expect(await stockOf('ajeno')).toBe(10);
  });
});
