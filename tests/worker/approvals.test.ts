/**
 * Autorizaciones del dueño (routes/approvals.ts): el empleado pide, el dueño
 * aprueba o rechaza, y solo al aprobar se ejecuta el cambio.
 */
import { createWorker, seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';
import { toTeamMemberContext } from '../../cloudflare-migration/src/middleware/team-permissions';

const cajera = toTeamMemberContext({
  id: 'tm_ana', role: 'cajero', permissions: '[]', full_name: 'Ana Cajera', email: 'ana@correo.com',
});
const item = (product_id: string, quantity: number, unit_price = 2500) => ({
  product_id, quantity, unit_price, subtotal: unit_price * quantity,
});

let db: D1DatabaseFake;
const asOwner = () => createWorker(TENANT_ID, db);
const asCajera = () => createWorker(TENANT_ID, db, cajera);
const stock = (id: string) => db.get<{ stock: number }>('SELECT stock FROM products WHERE id = ?', id)!.stock;
const count = (table: string) => db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)!.n;

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  seed(db);
  db.insert('team_members', {
    id: 'tm_ana', tenant_id: TENANT_ID, owner_id: TENANT_ID, clerk_user_id: 'clerk_ana',
    email: 'ana@correo.com', full_name: 'Ana Cajera', role: 'cajero', permissions: '[]',
    status: 'active', invitation_status: 'accepted',
  });
});

async function pedir(method: string, path: string, body?: unknown, reason = 'El cliente devolvió el producto') {
  return asCajera().call('POST', '/api/approvals', { method, path, body, reason });
}

it('anular una venta: la cajera la pide, el dueño la ve y al aprobar queda anulada y vuelve el stock', async () => {
  const { json: venta } = await asOwner().call('POST', '/api/sales', {
    total: 7500, payment_method: 'efectivo', items: [item('prod_pan', 3)],
  });
  expect(stock('prod_pan')).toBe(2);

  // La cajera no tiene Cancelar Ventas: anular le pide autorización
  const directo = await asCajera().call('POST', `/api/sales/${venta.data.id}/anular`);
  expect(directo.status).toBe(403);
  expect(directo.json.can_request_approval).toBe(true);

  const pedido = await pedir('POST', `/api/sales/${venta.data.id}/anular`);
  expect(pedido.status).toBe(201);
  expect(pedido.json.data.summary).toMatch(/Anular la venta VTA-.* de \$7\.500 .*Queda en el historial como anulada/);
  expect(stock('prod_pan')).toBe(2); // nada cambia todavía

  const lista = await asOwner().call('GET', '/api/approvals?status=pending');
  expect(lista.json.data).toHaveLength(1);
  expect(lista.json.data[0]).toMatchObject({ requester_name: 'Ana Cajera', reason: 'El cliente devolvió el producto' });

  // La cajera no se la puede aprobar a sí misma
  expect((await asCajera().call('POST', `/api/approvals/${pedido.json.data.id}/approve`)).status).toBe(403);

  const ok = await asOwner().call('POST', `/api/approvals/${pedido.json.data.id}/approve`);
  expect(ok.status).toBe(200);
  expect(count('sales')).toBe(1); // sigue en el historial…
  expect(db.get<{ status: string }>('SELECT status FROM sales')!.status).toBe('cancelada'); // …como anulada
  expect(stock('prod_pan')).toBe(5);

  // Dos clics no la ejecutan dos veces
  expect((await asOwner().call('POST', `/api/approvals/${pedido.json.data.id}/approve`)).status).toBe(409);
  expect(stock('prod_pan')).toBe(5);
});

it('eliminar una venta del historial se describe como eliminar, no como anular', async () => {
  const { json: venta } = await asOwner().call('POST', '/api/sales', {
    total: 2500, payment_method: 'efectivo', items: [item('prod_pan', 1)],
  });
  const pedido = await pedir('DELETE', `/api/sales/${venta.data.id}`);
  expect(pedido.json.data.summary).toMatch(/^Eliminar del historial la venta VTA-/);
});

it('cambiar un precio: el dueño ve antes → después y, si rechaza, no cambia nada', async () => {
  const pedido = await pedir('PUT', '/api/products/prod_pan', { sale_price: 2000 }, 'Bajó el precio del proveedor');
  expect(pedido.json.data.summary).toBe('Cambiar el producto «Pan tajado»: precio: $2.500 → $2.000');

  const no = await asOwner().call('POST', `/api/approvals/${pedido.json.data.id}/reject`, { note: 'No todavía' });
  expect(no.status).toBe(200);
  expect(db.get<{ sale_price: number }>('SELECT sale_price FROM products WHERE id = ?', 'prod_pan')!.sale_price).toBe(2500);

  const mias = await asCajera().call('GET', '/api/approvals');
  expect(mias.json.data[0]).toMatchObject({ status: 'rejected', result: 'No todavía' });
});

it('el resumen solo muestra lo que cambió, aunque el formulario mande el producto completo', async () => {
  const pedido = await pedir('PUT', '/api/products/prod_pan', {
    name: 'Pan tajado', sale_price: 2000, sell_by_unit: false, is_active: true,
  }, 'Bajó');
  expect(pedido.json.data.summary).toBe('Cambiar el producto «Pan tajado»: precio: $2.500 → $2.000');
});

it('el resumen no muestra enlaces, ids ni nombres técnicos', async () => {
  const pedido = await pedir('PUT', '/api/products/prod_pan', {
    cost_price: 1001, category_id: 'cat_x1', images: ['https://res.cloudinary.com/x.jpg'], main_image_index: 1,
    sold_by_weight: true, tax_rate: 0, campo_nuevo: 'zzz',
  });
  expect(pedido.json.data.summary).toBe(
    'Cambiar el producto «Pan tajado»: costo: $1.000 → $1.001; cambia la categoría; cambia las fotos; se vende por peso: no → sí; otros datos'
  );
});

it('vender por debajo del precio: al aprobar se registra la venta a nombre de la cajera', async () => {
  const body = { total: 1000, payment_method: 'efectivo', items: [item('prod_pan', 1, 1000)] };
  expect((await asCajera().call('POST', '/api/sales', body)).status).toBe(403);

  const pedido = await pedir('POST', '/api/sales', body, 'Pan del día anterior');
  expect(pedido.json.data.summary).toMatch(/Pan tajado × 1 a \$1\.000 \(precio normal \$2\.500\)/);

  const ok = await asOwner().call('POST', `/api/approvals/${pedido.json.data.id}/approve`);
  expect(ok.status).toBe(200);
  const venta = db.get<{ cashier_name: string; total: number }>('SELECT cashier_name, total FROM sales')!;
  expect(venta).toMatchObject({ cashier_name: 'Ana Cajera', total: 1000 });
  expect(stock('prod_pan')).toBe(4);
});

it('si al aprobar ya no se puede (p. ej. se acabó el stock), queda como fallida y no hace nada', async () => {
  const body = { total: 4000, payment_method: 'efectivo', items: [item('prod_pan', 4, 1000)] };
  const pedido = await pedir('POST', '/api/sales', body, 'Promoción');
  db.sqlite.exec(`UPDATE products SET stock = 1 WHERE id = 'prod_pan'`);

  const res = await asOwner().call('POST', `/api/approvals/${pedido.json.data.id}/approve`);
  expect(res.status).toBe(409);
  expect(res.json.error).toMatch(/stock/);
  expect(count('sales')).toBe(0);
  expect(db.get<{ status: string }>('SELECT status FROM approval_requests')!.status).toBe('failed');
});

it('lo que es solo del dueño no se puede pedir, y siempre hay que dar un motivo', async () => {
  expect((await pedir('POST', '/api/team-invitations', { email: 'x@x.com', role: 'admin' })).status).toBe(403);
  expect((await pedir('POST', '/api/sales/import', { invoices: [] })).status).toBe(403);
  expect((await pedir('PUT', '/api/user-profiles/tenant_tienda', { subscription_status: 'active' })).status).toBe(403);
  expect((await pedir('DELETE', '/api/sales/x', undefined, '  ')).status).toBe(400);
  expect(count('approval_requests')).toBe(0);
});

it('la cajera puede cancelar su propia solicitud pendiente', async () => {
  const pedido = await pedir('PUT', '/api/products/prod_pan', { sale_price: 1 });
  expect((await asCajera().call('POST', `/api/approvals/${pedido.json.data.id}/cancel`)).status).toBe(200);
  expect((await asOwner().call('POST', `/api/approvals/${pedido.json.data.id}/approve`)).status).toBe(409);
});
