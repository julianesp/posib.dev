/**
 * Cuentas por pagar (/api/payables, migración 040): deudas con proveedores,
 * abonos que recalculan el saldo, salida de la caja y permisos.
 */
import { Hono } from 'hono';
import payablesRoutes, { addDays, colombiaToday, daysBetween } from '../../cloudflare-migration/src/routes/payables';
import cashRoutes from '../../cloudflare-migration/src/routes/cash-sessions';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;

const call = async (clerkUserId: string, method: string, url: string, body?: unknown, tenantId = 't_tienda') => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: tenantId } as never);
    c.set('clerkUserId' as never, clerkUserId as never);
    await next();
  });
  app.route('/api/payables', payablesRoutes);
  app.route('/api/cash-sessions', cashRoutes);
  const res = await app.request(
    url,
    { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
    { DB: db }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
};

const owner = (method: string, url: string, body?: unknown) => call('clerk_dueno', method, url, body);

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  for (const [id, clerk] of [['t_tienda', 'clerk_dueno'], ['t_vecina', 'clerk_vecina']]) {
    db.insert('user_profiles', { id, clerk_user_id: clerk, email: `${id}@tienda.co`, full_name: 'Doña Marta', role: 'admin', subscription_status: 'active' });
  }
  db.insert('team_members', {
    id: 'm1', tenant_id: 't_tienda', owner_id: 't_tienda', clerk_user_id: 'clerk_cajera', email: 'cajera@tienda.co', full_name: 'Luz',
    role: 'cajero', permissions: JSON.stringify(['access_pos', 'process_sales']), status: 'active', invitation_status: 'accepted',
  });
  db.insert('team_members', {
    id: 'm2', tenant_id: 't_tienda', owner_id: 't_tienda', clerk_user_id: 'clerk_admin', email: 'admin@tienda.co', full_name: 'Pedro',
    role: 'custom', permissions: JSON.stringify(['view_suppliers', 'manage_purchase_orders']), status: 'active', invitation_status: 'accepted',
  });
});

describe('fechas', () => {
  it('suma días y cuenta días hasta el vencimiento', () => {
    expect(addDays('2026-12-28', 8)).toBe('2027-01-05');
    expect(daysBetween('2026-12-08', '2026-12-05')).toBe(-3);
    // 3 AM UTC del 9 = 10 PM del 8 en Colombia
    expect(colombiaToday(Date.parse('2026-12-09T03:00:00Z'))).toBe('2026-12-08');
  });
});

describe('cuentas por pagar', () => {
  it('crea la cuenta con plazo en días y crea el proveedor si no existe (una sola vez)', async () => {
    const a = await owner('POST', '/api/payables', { supplier_name: 'Postobón', total: '350.000', credit_days: 15 });
    expect(a.status).toBe(201);
    expect(a.json.data).toMatchObject({ supplier_name: 'Postobón', total: 350000, pending: 350000, status: 'pendiente', days_until_due: 15 });
    expect(a.json.data.due_date).toBe(addDays(colombiaToday(), 15));

    const b = await owner('POST', '/api/payables', { supplier_name: '  postobón ', total: 100000 });
    expect(b.json.data.supplier_id).toBe(a.json.data.supplier_id);
    expect(b.json.data.supplier_name).toBe('Postobón');
    const sups = db.sqlite.prepare(`SELECT COUNT(*) n FROM suppliers WHERE tenant_id = 't_tienda'`).get() as { n: number };
    expect(sups.n).toBe(1);
  });

  it('valida valor y proveedor', async () => {
    expect((await owner('POST', '/api/payables', { supplier_name: 'X', total: 0 })).status).toBe(400);
    expect((await owner('POST', '/api/payables', { total: 5000 })).status).toBe(400);
    expect((await owner('POST', '/api/payables', { supplier_name: 'X', total: 5000, credit_days: 900 })).status).toBe(400);
  });

  it('los abonos recalculan el saldo, cambian el estado y no dejan pagar de más', async () => {
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Alpina', total: 200000 });
    const id = json.data.id;

    const p1 = await owner('POST', `/api/payables/${id}/payments`, { amount: 50000, payment_method: 'nequi' });
    expect(p1.status).toBe(201);
    expect(p1.json.data.bill).toMatchObject({ amount_paid: 50000, pending: 150000, status: 'parcial' });

    expect((await owner('POST', `/api/payables/${id}/payments`, { amount: 160000, payment_method: 'efectivo' })).status).toBe(400);
    expect((await owner('POST', `/api/payables/${id}/payments`, { amount: 1000, payment_method: 'cheque' })).status).toBe(400);

    const p2 = await owner('POST', `/api/payables/${id}/payments`, { amount: 150000, payment_method: 'transferencia' });
    expect(p2.json.data.bill).toMatchObject({ amount_paid: 200000, pending: 0, status: 'pagada' });

    const detail = await owner('GET', `/api/payables/${id}`);
    expect(detail.json.data.payments).toHaveLength(2);

    // Borrar un pago devuelve la deuda
    const pid = detail.json.data.payments[0].id;
    expect((await owner('DELETE', `/api/payables/${id}/payments/${pid}`)).status).toBe(200);
    const after = await owner('GET', `/api/payables/${id}`);
    expect(after.json.data.status).toBe('parcial');
  });

  it('un pago en efectivo puede salir de la caja abierta y se descuenta del cuadre', async () => {
    await owner('POST', '/api/cash-sessions/open', { opening_amount: 100000 });
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Huevos Don Luis', total: 60000 });

    const pay = await owner('POST', `/api/payables/${json.data.id}/payments`, { amount: 60000, payment_method: 'efectivo', from_cash: true });
    expect(pay.json.data.from_cash).toBe(true);
    const movs = db.sqlite.prepare(`SELECT kind, amount, reason FROM cash_movements WHERE tenant_id = 't_tienda'`).all();
    expect(movs).toEqual([{ kind: 'salida', amount: 60000, reason: 'Pago a proveedor: Huevos Don Luis' }]);

    // Borrar el pago con la caja abierta quita también la salida
    const detail = await owner('GET', `/api/payables/${json.data.id}`);
    await owner('DELETE', `/api/payables/${json.data.id}/payments/${detail.json.data.payments[0].id}`);
    expect(db.sqlite.prepare(`SELECT COUNT(*) n FROM cash_movements`).get()).toEqual({ n: 0 });
  });

  it('sin caja abierta el pago se registra y avisa que no salió de la caja', async () => {
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Bimbo', total: 30000 });
    const pay = await owner('POST', `/api/payables/${json.data.id}/payments`, { amount: 10000, payment_method: 'efectivo', from_cash: true });
    expect(pay.status).toBe(201);
    expect(pay.json.data).toMatchObject({ from_cash: false, cash_open: false });
  });

  it('el resumen separa lo vencido y lo que vence esta semana', async () => {
    const today = colombiaToday();
    await owner('POST', '/api/payables', { supplier_name: 'A', total: 10000, due_date: addDays(today, -2) });
    await owner('POST', '/api/payables', { supplier_name: 'B', total: 20000, due_date: addDays(today, 3) });
    await owner('POST', '/api/payables', { supplier_name: 'C', total: 40000, due_date: addDays(today, 30) });
    await owner('POST', '/api/payables', { supplier_name: 'A', total: 5000 });

    const { json } = await owner('GET', '/api/payables');
    expect(json.data.summary).toMatchObject({
      total_pending: 75000, open_count: 4, overdue_total: 10000, overdue_count: 1, due_soon_total: 20000, due_soon_count: 1,
    });
    expect(json.data.summary.by_supplier[0]).toEqual({ supplier_name: 'C', pending: 40000, count: 1 });
    // Las vencidas primero, las sin fecha al final
    expect(json.data.bills.map((b: { supplier_name: string }) => b.supplier_name)).toEqual(['A', 'B', 'C', 'A']);
  });

  it('no deja borrar una cuenta con pagos; sin pagos sí', async () => {
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Zenú', total: 50000 });
    await owner('POST', `/api/payables/${json.data.id}/payments`, { amount: 1000, payment_method: 'nequi' });
    expect((await owner('DELETE', `/api/payables/${json.data.id}`)).status).toBe(409);
    const other = await owner('POST', '/api/payables', { supplier_name: 'Zenú', total: 1000 });
    expect((await owner('DELETE', `/api/payables/${other.json.data.id}`)).status).toBe(200);
  });

  it('no deja bajar el valor por debajo de lo abonado', async () => {
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Colanta', total: 50000 });
    await owner('POST', `/api/payables/${json.data.id}/payments`, { amount: 30000, payment_method: 'nequi' });
    expect((await owner('PUT', `/api/payables/${json.data.id}`, { total: 20000 })).status).toBe(400);
    const ok = await owner('PUT', `/api/payables/${json.data.id}`, { total: 30000 });
    expect(ok.json.data.status).toBe('pagada');
  });
});

describe('permisos', () => {
  it('la cajera no ve ni registra; un empleado con permiso de compras sí, pero no borra', async () => {
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Nutresa', total: 80000 });
    expect((await call('clerk_cajera', 'GET', '/api/payables')).status).toBe(403);
    expect((await call('clerk_cajera', 'POST', '/api/payables', { supplier_name: 'X', total: 1 })).status).toBe(403);

    expect((await call('clerk_admin', 'GET', '/api/payables')).status).toBe(200);
    const pay = await call('clerk_admin', 'POST', `/api/payables/${json.data.id}/payments`, { amount: 1000, payment_method: 'nequi' });
    expect(pay.status).toBe(201);
    const detail = await owner('GET', `/api/payables/${json.data.id}`);
    expect(detail.json.data.payments[0].created_by_name).toBe('Pedro');
    expect((await call('clerk_admin', 'DELETE', `/api/payables/${json.data.id}/payments/${detail.json.data.payments[0].id}`)).status).toBe(403);
  });

  it('una tienda no ve ni paga las cuentas de otra', async () => {
    const { json } = await owner('POST', '/api/payables', { supplier_name: 'Postobón', total: 80000 });
    expect((await call('clerk_vecina', 'GET', `/api/payables/${json.data.id}`, undefined, 't_vecina')).status).toBe(404);
    expect(
      (await call('clerk_vecina', 'POST', `/api/payables/${json.data.id}/payments`, { amount: 1000, payment_method: 'nequi' }, 't_vecina')).status
    ).toBe(404);
    const list = await call('clerk_vecina', 'GET', '/api/payables', undefined, 't_vecina');
    expect(list.json.data.bills).toEqual([]);
  });
});

describe('factura por foto (POST /api/payables/invoice)', () => {
  beforeEach(() => {
    db.insert('suppliers', { id: 'sup_post', tenant_id: 't_tienda', name: 'Postobón' });
    db.insert('products', { id: 'p_coca', tenant_id: 't_tienda', name: 'Coca-Cola 1.5L', cost_price: 4000, sale_price: 5500, stock: 3 });
    db.insert('products', { id: 'p_ajeno', tenant_id: 't_vecina', name: 'De la vecina', cost_price: 1, sale_price: 1, stock: 1 });
  });

  const invoice = (extra: Record<string, unknown> = {}) => ({
    supplier_id: 'sup_post',
    invoice_number: 'FE-123',
    invoice_total: 95000,
    items: [
      { product_id: 'p_coca', name: 'Coca-Cola 1.5L', quantity: 12, unit_cost: 4200 },
      { name: 'Agua Cristal 600ml', barcode: '7702', quantity: 24, unit_cost: 1500, sale_price: 2000 },
    ],
    paid: false,
    credit_days: 15,
    ...extra,
  });

  it('suma stock y costo, crea los nuevos, registra la compra y la deuda en un solo paso', async () => {
    const res = await owner('POST', '/api/payables/invoice', invoice());
    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({ created: 1, updated: 1, total: 95000 });

    expect(db.sqlite.prepare(`SELECT stock, cost_price FROM products WHERE id = 'p_coca'`).get()).toEqual({ stock: 15, cost_price: 4200 });
    const agua = db.sqlite.prepare(`SELECT stock, cost_price, sale_price, supplier_id, barcode FROM products WHERE name = 'Agua Cristal 600ml'`).get();
    expect(agua).toEqual({ stock: 24, cost_price: 1500, sale_price: 2000, supplier_id: 'sup_post', barcode: '7702' });

    const po = db.sqlite.prepare(`SELECT status, subtotal, tax, total, invoice_number FROM purchase_orders`).get();
    expect(po).toEqual({ status: 'recibida', subtotal: 86400, tax: 8600, total: 95000, invoice_number: 'FE-123' });
    expect(db.sqlite.prepare(`SELECT COUNT(*) n FROM purchase_order_items`).get()).toEqual({ n: 2 });

    // La deuda queda por el total de la factura (con IVA), ligada a la compra.
    expect(res.json.data.bill).toMatchObject({ total: 95000, supplier_name: 'Postobón', invoice_number: 'FE-123', days_until_due: 15 });
    expect(res.json.data.bill.purchase_order_id).toBe(res.json.data.purchase_order_id);
  });

  it('pagada de contado no crea deuda; en efectivo puede salir de la caja', async () => {
    await owner('POST', '/api/cash-sessions/open', { opening_amount: 200000 });
    const res = await owner('POST', '/api/payables/invoice', invoice({ paid: true, from_cash: true }));
    expect(res.json.data.bill).toBeNull();
    expect(res.json.data.from_cash).toBe(true);
    expect(db.sqlite.prepare(`SELECT COUNT(*) n FROM supplier_bills`).get()).toEqual({ n: 0 });
    expect(db.sqlite.prepare(`SELECT amount, reason FROM cash_movements`).get()).toEqual({ amount: 95000, reason: 'Pago a proveedor: Postobón' });
  });

  it('avisa si la misma factura del mismo proveedor ya se subió (y deja guardarla si se confirma)', async () => {
    await owner('POST', '/api/payables/invoice', invoice());
    const again = await owner('POST', '/api/payables/invoice', invoice({ invoice_number: ' fe-123 ' }));
    expect(again.status).toBe(409);
    expect(again.json.error).toContain('ya la subiste');
    expect(db.sqlite.prepare(`SELECT stock FROM products WHERE id = 'p_coca'`).get()).toEqual({ stock: 15 });

    const forced = await owner('POST', '/api/payables/invoice', invoice({ allow_duplicate: true }));
    expect(forced.status).toBe(201);
  });

  it('si algo falla no guarda nada (ni stock ni compra ni deuda)', async () => {
    const res = await owner('POST', '/api/payables/invoice', invoice({
      items: [
        { product_id: 'p_coca', name: 'Coca-Cola 1.5L', quantity: 12, unit_cost: 4200 },
        { product_id: 'p_ajeno', name: 'De la vecina', quantity: 1, unit_cost: 1 },
      ],
    }));
    expect(res.status).toBe(404);
    expect(db.sqlite.prepare(`SELECT stock FROM products WHERE id = 'p_coca'`).get()).toEqual({ stock: 3 });
    expect(db.sqlite.prepare(`SELECT COUNT(*) n FROM purchase_orders`).get()).toEqual({ n: 0 });
    expect(db.sqlite.prepare(`SELECT stock FROM products WHERE id = 'p_ajeno'`).get()).toEqual({ stock: 1 });
  });

  it('acepta cantidades con decimales (kilos) y crea el proveedor si viene por nombre', async () => {
    const res = await owner('POST', '/api/payables/invoice', {
      supplier_name: 'Don Luis (fruver)',
      items: [{ name: 'Tomate chonto', quantity: 12.5, unit_cost: 2400, sale_price: 3500 }],
      paid: false,
    });
    expect(res.status).toBe(201);
    expect(res.json.data.bill).toMatchObject({ total: 30000, supplier_name: 'Don Luis (fruver)', due_date: null });
    expect(db.sqlite.prepare(`SELECT stock FROM products WHERE name = 'Tomate chonto'`).get()).toEqual({ stock: 12.5 });
  });

  it('valida productos y permisos', async () => {
    expect((await owner('POST', '/api/payables/invoice', invoice({ items: [] }))).status).toBe(400);
    expect((await owner('POST', '/api/payables/invoice', invoice({ items: [{ name: 'X', quantity: 0, unit_cost: 1, sale_price: 1 }] }))).status).toBe(400);
    expect((await call('clerk_cajera', 'POST', '/api/payables/invoice', invoice())).status).toBe(403);
  });
});
