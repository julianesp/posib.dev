/**
 * Rutas reales del Worker (/api/sales) contra el esquema real de D1 en memoria.
 */
import { OTHER_TENANT_ID, createWorker, seed } from './helpers/worker-app';

type Worker = ReturnType<typeof createWorker>;

const item = (product_id: string, quantity: number, unit_price = 2500) => ({
  product_id,
  quantity,
  unit_price,
  subtotal: unit_price * quantity,
});

const stockOf = (w: Worker, id: string) =>
  w.db.get<{ stock: number }>('SELECT stock FROM products WHERE id = ?', id)!.stock;

function sell(w: Worker, body: Record<string, unknown>) {
  const items = (body.items as ReturnType<typeof item>[]) ?? [];
  const total = items.reduce((sum, i) => sum + i.subtotal, 0);
  return w.call('POST', '/api/sales', { total, payment_method: 'efectivo', ...body });
}

let w: Worker;

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  w = createWorker();
  seed(w.db);
});

describe('POST /api/sales', () => {
  it('registra una venta en efectivo, sus items y descuenta el stock', async () => {
    const { status, json } = await sell(w, {
      items: [item('prod_gaseosa', 3), item('prod_pan', 1, 4200)],
    });

    expect(status).toBe(201);
    expect(json.data).toMatchObject({
      total: 11700,
      payment_method: 'efectivo',
      status: 'completada',
      payment_status: null,
      amount_pending: null,
    });
    expect(json.data.sale_number).toMatch(/^VTA-\d{8}-000001$/);
    expect(json.data.items).toHaveLength(2);
    expect(stockOf(w, 'prod_gaseosa')).toBe(17);
    expect(stockOf(w, 'prod_pan')).toBe(4);
  });

  it('varios computadores vendiendo a la vez: no se pierde stock ni se repite el número', async () => {
    // 5 cajas venden el mismo producto en paralelo (stock inicial 20)
    const results = await Promise.all(
      Array.from({ length: 5 }, () => sell(w, { items: [item('prod_gaseosa', 2)] })),
    );

    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(stockOf(w, 'prod_gaseosa')).toBe(10);
    const numbers = results.map((r) => r.json.data.sale_number);
    expect(new Set(numbers).size).toBe(5);
  });

  it('no descuenta stock de productos sin control de inventario', async () => {
    await sell(w, { items: [item('prod_servicio', 2, 10000)] });
    expect(stockOf(w, 'prod_servicio')).toBe(0);
  });

  it('una venta fiada queda pendiente y con todo el saldo por cobrar', async () => {
    const { json } = await sell(w, {
      payment_method: 'credito',
      customer_id: 'cli_rosa',
      items: [item('prod_gaseosa', 4)],
    });

    expect(json.data).toMatchObject({
      status: 'pendiente', // no cuenta en las estadísticas hasta que se pague
      payment_status: 'pendiente',
      amount_paid: 0,
      amount_pending: 10000,
    });
  });

  it('acepta pagos con Nequi (antes los rechazaba el CHECK de la tabla)', async () => {
    const { status } = await sell(w, { payment_method: 'nequi', items: [item('prod_pan', 1)] });
    expect(status).toBe(201);
  });

  it('numera las ventas de forma consecutiva por tienda', async () => {
    await sell(w, { items: [item('prod_pan', 1)] });
    const { json } = await sell(w, { items: [item('prod_pan', 1)] });
    expect(json.data.sale_number).toMatch(/-000002$/);
  });

  it.each([
    ['sin items', { items: [] }],
    ['sin método de pago', { payment_method: undefined, items: [item('prod_pan', 1)] }],
    ['cantidad 0', { items: [item('prod_pan', 0)] }],
    ['item sin subtotal', { items: [{ product_id: 'prod_pan', quantity: 1, unit_price: 2500 }] }],
  ])('rechaza una venta %s y no guarda nada', async (_case, body) => {
    const { status } = await w.call('POST', '/api/sales', { total: 2500, payment_method: 'efectivo', ...body });

    expect(status).toBe(400);
    expect(w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sales')!.n).toBe(0);
    expect(stockOf(w, 'prod_pan')).toBe(5);
  });

  // BUG conocido: el número sale de COUNT(*) + 1, así que al borrar una venta
  // la siguiente repite el número de la última. Cuando se corrija, quitar `.failing`.
  it.failing('no repite números de venta después de eliminar una', async () => {
    const first = await sell(w, { items: [item('prod_pan', 1)] });
    await sell(w, { items: [item('prod_pan', 1)] });
    const third = await sell(w, { items: [item('prod_pan', 1)] });
    await w.call('DELETE', `/api/sales/${first.json.data.id}`);

    const fourth = await sell(w, { items: [item('prod_pan', 1)] });

    expect(fourth.json.data.sale_number).not.toBe(third.json.data.sale_number);
  });

  it('rechaza productos de otra tienda', async () => {
    const { status } = await sell(w, { items: [item('prod_ajeno', 1)] });
    expect(status).toBe(400);
    expect(w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sales')!.n).toBe(0);
  });
});

describe('POST /api/sales — stock con varios dispositivos', () => {
  const countSales = () => w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sales')!.n;

  it('rechaza la venta si no alcanza el stock y no guarda nada', async () => {
    // Pan tajado tiene 5
    const { status, json } = await sell(w, {
      items: [item('prod_gaseosa', 1), item('prod_pan', 6)],
    });

    expect(status).toBe(409);
    expect(json.error).toMatch(/Pan tajado/);
    expect(countSales()).toBe(0);
    expect(stockOf(w, 'prod_pan')).toBe(5);
    expect(stockOf(w, 'prod_gaseosa')).toBe(20);
  });

  it('suma las líneas repetidas del mismo producto al validar', async () => {
    const { status } = await sell(w, { items: [item('prod_pan', 3), item('prod_pan', 3)] });
    expect(status).toBe(409);
    expect(stockOf(w, 'prod_pan')).toBe(5);
  });

  it('dos dispositivos se pelean lo último: el stock nunca queda negativo', async () => {
    // 5 cajas intentan vender 2 panes a la vez; solo hay 5 → solo 2 ventas pasan.
    const results = await Promise.all(
      Array.from({ length: 5 }, () => sell(w, { items: [item('prod_pan', 2)] })),
    );

    const ok = results.filter((r) => r.status === 201).length;
    expect(ok).toBe(2);
    expect(results.filter((r) => r.status === 409)).toHaveLength(3);
    expect(stockOf(w, 'prod_pan')).toBe(1);
    expect(countSales()).toBe(2);
    expect(w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sale_items')!.n).toBe(2);
  });

  it('si otro dispositivo vende lo último justo antes de guardar, deshace la venta entera', async () => {
    // Entre la validación (había 5 panes) y el guardado, otra caja deja 1.
    const realBatch = w.db.batch.bind(w.db);
    jest.spyOn(w.db, 'batch').mockImplementationOnce(async (statements) => {
      w.db.sqlite.exec(`UPDATE products SET stock = 1 WHERE id = 'prod_pan'`);
      return realBatch(statements);
    });

    const { status, json } = await sell(w, {
      items: [item('prod_gaseosa', 2), item('prod_pan', 3)],
    });

    expect(status).toBe(409);
    expect(json.error).toMatch(/otro dispositivo/);
    expect(countSales()).toBe(0);
    expect(w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sale_items')!.n).toBe(0);
    expect(stockOf(w, 'prod_gaseosa')).toBe(20); // se devolvió lo que sí alcanzó a restar
    expect(stockOf(w, 'prod_pan')).toBe(1);
  });

  it('se puede vender hasta dejar el stock exactamente en 0', async () => {
    const { status } = await sell(w, { items: [item('prod_pan', 5)] });
    expect(status).toBe(201);
    expect(stockOf(w, 'prod_pan')).toBe(0);
  });

  it('venta por unidad suelta: descuenta stock_quantity (paquetes) y guarda las unidades', async () => {
    // 6 unidades de un paquete de 30 = 0,2 paquetes
    const { status, json } = await sell(w, {
      items: [{ ...item('prod_gaseosa', 6, 500), stock_quantity: 0.2 }],
    });

    expect(status).toBe(201);
    expect(json.data.items[0].quantity).toBe(6);
    expect(stockOf(w, 'prod_gaseosa')).toBeCloseTo(19.8);

    // Al borrar la venta vuelven los 0,2 paquetes, no 6
    await w.call('DELETE', `/api/sales/${json.data.id}`);
    expect(stockOf(w, 'prod_gaseosa')).toBeCloseTo(20);
  });

  it('rechaza un stock_quantity inválido', async () => {
    const { status } = await sell(w, { items: [{ ...item('prod_pan', 1), stock_quantity: -1 }] });
    expect(status).toBe(400);
  });

  it('una venta hecha sin internet se registra aunque el stock ya no alcance', async () => {
    const { status } = await sell(w, { allow_oversell: true, items: [item('prod_pan', 7)] });
    expect(status).toBe(201);
    expect(stockOf(w, 'prod_pan')).toBe(-2);
  });

  it('los productos sin control de inventario se venden aunque tengan stock 0', async () => {
    const { status } = await sell(w, { items: [item('prod_servicio', 3, 10000)] });
    expect(status).toBe(201);
  });
});

describe('POST /api/sales — ventas hechas sin internet que se suben después', () => {
  const salesCount = () =>
    w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sales')!.n;

  it('si la misma venta llega dos veces, no se duplica ni descuenta el stock otra vez', async () => {
    const venta = {
      allow_oversell: true,
      client_sale_id: 'offline-1734700000000-abc123def456',
      items: [item('prod_gaseosa', 3)],
    };

    const first = await sell(w, venta);
    const second = await sell(w, venta);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.json.duplicate).toBe(true);
    expect(second.json.data.id).toBe(first.json.data.id);
    expect(second.json.data.items).toHaveLength(1);
    expect(salesCount()).toBe(1);
    expect(stockOf(w, 'prod_gaseosa')).toBe(17);
  });

  it('dos envíos a la vez de la misma venta dejan una sola', async () => {
    const venta = {
      allow_oversell: true,
      client_sale_id: 'offline-1734700000000-paralelo0001',
      items: [item('prod_gaseosa', 2)],
    };

    const results = await Promise.all([sell(w, venta), sell(w, venta), sell(w, venta)]);

    expect(results.every((r) => r.status === 200 || r.status === 201)).toBe(true);
    expect(new Set(results.map((r) => r.json.data.id)).size).toBe(1);
    expect(salesCount()).toBe(1);
    expect(stockOf(w, 'prod_gaseosa')).toBe(18);
  });

  it('el mismo id en otra tienda es otra venta', async () => {
    const venta = {
      allow_oversell: true,
      client_sale_id: 'offline-1734700000000-mismoid00001',
      items: [item('prod_gaseosa', 1)],
    };
    await sell(w, venta);
    const vecina = createWorker(OTHER_TENANT_ID, w.db);
    const { status, json } = await vecina.call('POST', '/api/sales', {
      total: 2500,
      payment_method: 'efectivo',
      allow_oversell: true,
      client_sale_id: venta.client_sale_id,
      items: [item('prod_ajeno', 1)],
    });
    expect(status).toBe(201);
    expect(json.duplicate).toBeUndefined();
    expect(json.data.tenant_id).toBe(OTHER_TENANT_ID);
    expect(salesCount()).toBe(2);
  });

  it('queda con la hora en que se vendió, no con la hora en que volvió el internet', async () => {
    const soldAt = new Date(Date.now() - 26 * 60 * 60 * 1000); // ayer
    const { status, json } = await sell(w, {
      allow_oversell: true,
      client_sale_id: 'offline-1734700000000-ayer00000001',
      sold_at: soldAt.toISOString(),
      items: [item('prod_pan', 1, 4200)],
    });

    expect(status).toBe(201);
    expect(json.data.created_at).toBe(soldAt.toISOString());
    expect(json.data.items[0].created_at).toBe(soldAt.toISOString());
    const ymd = soldAt.toISOString().slice(0, 10).replace(/-/g, '');
    expect(json.data.sale_number).toMatch(new RegExp(`^VTA-${ymd}-`));
  });

  it('ignora fechas futuras o de hace más de 30 días', async () => {
    const before = Date.now();
    const futura = await sell(w, {
      allow_oversell: true,
      sold_at: new Date(before + 3 * 24 * 60 * 60 * 1000).toISOString(),
      items: [item('prod_pan', 1, 4200)],
    });
    const vieja = await sell(w, {
      allow_oversell: true,
      sold_at: new Date(before - 40 * 24 * 60 * 60 * 1000).toISOString(),
      items: [item('prod_pan', 1, 4200)],
    });

    for (const r of [futura, vieja]) {
      expect(new Date(r.json.data.created_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
    }
  });

  it('una venta normal (con internet) no puede cambiar su fecha', async () => {
    const before = Date.now();
    const { json } = await sell(w, {
      sold_at: new Date(before - 5 * 24 * 60 * 60 * 1000).toISOString(),
      items: [item('prod_pan', 1, 4200)],
    });
    expect(new Date(json.data.created_at).getTime()).toBeGreaterThanOrEqual(before - 1000);
  });

  it('rechaza ids raros como client_sale_id (se ignoran)', async () => {
    const a = await sell(w, { allow_oversell: true, client_sale_id: "x'; DROP", items: [item('prod_pan', 1, 4200)] });
    const b = await sell(w, { allow_oversell: true, client_sale_id: "x'; DROP", items: [item('prod_pan', 1, 4200)] });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(salesCount()).toBe(2);
  });
});

describe('GET /api/sales', () => {
  it('devuelve las ventas con el nombre de cada producto y sin el token del pedido', async () => {
    await sell(w, { items: [item('prod_gaseosa', 1)] });
    w.db.sqlite.exec(`UPDATE sales SET order_token = 'secreto'`);

    const { json } = await w.call('GET', '/api/sales');

    expect(json.data).toHaveLength(1);
    expect(json.data[0].items[0].product.name).toBe('Gaseosa 350ml');
    expect(json.data[0]).not.toHaveProperty('order_token');
  });
});

describe('aislamiento entre tiendas (multi-tenant)', () => {
  it('una tienda no ve, ni consulta, ni borra las ventas de otra', async () => {
    const { json: created } = await sell(w, { items: [item('prod_gaseosa', 2)] });
    const saleId = created.data.id;
    const vecina = createWorker(OTHER_TENANT_ID, w.db);

    expect((await vecina.call('GET', '/api/sales')).json.data).toEqual([]);
    expect((await vecina.call('GET', `/api/sales/${saleId}`)).status).toBe(404);
    expect((await vecina.call('DELETE', `/api/sales/${saleId}`)).status).toBe(404);

    expect(stockOf(w, 'prod_gaseosa')).toBe(18);
    expect((await w.call('GET', `/api/sales/${saleId}`)).status).toBe(200);
  });
});

describe('DELETE /api/sales/:id', () => {
  it('elimina la venta y sus items y devuelve el stock', async () => {
    const { json } = await sell(w, { items: [item('prod_gaseosa', 5)] });
    expect(stockOf(w, 'prod_gaseosa')).toBe(15);

    const res = await w.call('DELETE', `/api/sales/${json.data.id}`);

    expect(res.status).toBe(200);
    expect(stockOf(w, 'prod_gaseosa')).toBe(20);
    expect(w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sale_items')!.n).toBe(0);
    expect((await w.call('GET', `/api/sales/${json.data.id}`)).status).toBe(404);
  });

  it('suma los puntos que calcula el servidor y los quita al borrar la venta', async () => {
    // 20 gaseosas = $50.000 → 10 puntos (los calcula el servidor; el POS no los manda)
    const { json } = await sell(w, {
      customer_id: 'cli_rosa',
      points_earned: 9999, // se ignora
      items: [item('prod_gaseosa', 20)],
    });
    expect(json.data.points_earned).toBe(10);
    expect(w.db.get<{ loyalty_points: number }>(
      'SELECT loyalty_points FROM customers WHERE id = ?',
      'cli_rosa'
    )!.loyalty_points).toBe(105); // tenía 95

    await w.call('DELETE', `/api/sales/${json.data.id}`);

    expect(w.db.get<{ loyalty_points: number }>(
      'SELECT loyalty_points FROM customers WHERE id = ?',
      'cli_rosa'
    )!.loyalty_points).toBe(95);
  });

  it('al borrar una venta fiada le quita ese saldo a la deuda del cliente', async () => {
    const { json } = await sell(w, {
      payment_method: 'credito',
      customer_id: 'cli_pedro',
      items: [item('prod_gaseosa', 4)],
    });

    // Pedro debía 30.000; el servidor le suma la venta fiada (10.000)…
    expect(w.db.get<{ current_debt: number }>(
      'SELECT current_debt FROM customers WHERE id = ?',
      'cli_pedro'
    )!.current_debt).toBe(40000);

    await w.call('DELETE', `/api/sales/${json.data.id}`);

    // …y al borrarla se la quita: vuelve a 30.000.
    expect(w.db.get<{ current_debt: number }>(
      'SELECT current_debt FROM customers WHERE id = ?',
      'cli_pedro'
    )!.current_debt).toBe(30000);
  });

  it('responde 404 si la venta no existe', async () => {
    expect((await w.call('DELETE', '/api/sales/no-existe')).status).toBe(404);
  });
});

const saleRow = (w: Worker, id: string) =>
  w.db.get<{ status: string; amount_pending: number; notes: string | null }>(
    'SELECT status, amount_pending, notes FROM sales WHERE id = ?',
    id,
  )!;
const customer = (w: Worker, id: string) =>
  w.db.get<{ current_debt: number; loyalty_points: number }>(
    'SELECT current_debt, loyalty_points FROM customers WHERE id = ?',
    id,
  )!;

describe('POST /api/sales/:id/anular', () => {
  it('deja la venta en el historial como anulada y devuelve el stock y los puntos', async () => {
    const { json } = await sell(w, { customer_id: 'cli_rosa', items: [item('prod_gaseosa', 20)] });
    expect(stockOf(w, 'prod_gaseosa')).toBe(0);
    expect(customer(w, 'cli_rosa').loyalty_points).toBe(105);

    const res = await w.call('POST', `/api/sales/${json.data.id}/anular`, { reason: 'Se equivocó de producto' });

    expect(res.status).toBe(200);
    expect(res.json.data.status).toBe('cancelada');
    expect(saleRow(w, json.data.id).notes).toMatch(/Anulada el .*: Se equivocó de producto/);
    expect(stockOf(w, 'prod_gaseosa')).toBe(20);
    expect(customer(w, 'cli_rosa').loyalty_points).toBe(95);
    // Sigue en el historial, con sus productos
    const detalle = await w.call('GET', `/api/sales/${json.data.id}`);
    expect(detalle.status).toBe(200);
    expect(w.db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sale_items')!.n).toBe(1);
  });

  it('anular dos veces no devuelve el stock dos veces', async () => {
    const { json } = await sell(w, { items: [item('prod_pan', 2)] });
    expect((await w.call('POST', `/api/sales/${json.data.id}/anular`)).status).toBe(200);
    const again = await w.call('POST', `/api/sales/${json.data.id}/anular`);
    expect(again.status).toBe(409);
    expect(stockOf(w, 'prod_pan')).toBe(5);
  });

  it('una venta fiada anulada sale de la deuda del cliente y ya no recibe abonos', async () => {
    const { json } = await sell(w, {
      payment_method: 'credito',
      customer_id: 'cli_pedro',
      items: [item('prod_gaseosa', 4)],
    });
    expect(customer(w, 'cli_pedro').current_debt).toBe(40000);

    await w.call('POST', `/api/sales/${json.data.id}/anular`);

    expect(customer(w, 'cli_pedro').current_debt).toBe(30000);
    expect(saleRow(w, json.data.id)).toMatchObject({ status: 'cancelada', amount_pending: 0 });
    const abono = await w.call('POST', '/api/credit-payments', {
      sale_id: json.data.id,
      customer_id: 'cli_pedro',
      amount: 1000,
      payment_method: 'efectivo',
      cashier_id: 'tenant_tienda',
    });
    expect(abono.status).toBe(400);
    expect(abono.json.error).toMatch(/anulada/);
  });

  it('una venta fiada sin pagar no le quita puntos que nunca recibió', async () => {
    const { json } = await sell(w, {
      payment_method: 'credito',
      customer_id: 'cli_rosa',
      items: [item('prod_gaseosa', 20)], // $50.000 → 10 puntos, que llegan al pagarla
    });
    expect(customer(w, 'cli_rosa').loyalty_points).toBe(95);

    await w.call('POST', `/api/sales/${json.data.id}/anular`);

    expect(customer(w, 'cli_rosa').loyalty_points).toBe(95);
  });

  it('borrar una venta ya anulada no devuelve el stock otra vez', async () => {
    const { json } = await sell(w, { items: [item('prod_pan', 3)] });
    await w.call('POST', `/api/sales/${json.data.id}/anular`);
    expect(stockOf(w, 'prod_pan')).toBe(5);

    await w.call('DELETE', `/api/sales/${json.data.id}`);

    expect(stockOf(w, 'prod_pan')).toBe(5);
  });

  it('una venta anulada no se puede volver a activar', async () => {
    const { json } = await sell(w, { items: [item('prod_pan', 1)] });
    await w.call('POST', `/api/sales/${json.data.id}/anular`);
    const res = await w.call('PUT', `/api/sales/${json.data.id}`, { status: 'completada' });
    expect(res.status).toBe(409);
    expect(saleRow(w, json.data.id).status).toBe('cancelada');
  });

  it('responde 404 si la venta es de otra tienda', async () => {
    const { json } = await sell(w, { items: [item('prod_pan', 1)] });
    const vecina = createWorker(OTHER_TENANT_ID, w.db);
    expect((await vecina.call('POST', `/api/sales/${json.data.id}/anular`)).status).toBe(404);
    expect(saleRow(w, json.data.id).status).toBe('completada');
  });
});

describe('pedidos web: el stock solo se devuelve si se había descontado', () => {
  // Un pedido web descuenta el stock solo cuando el tendero confirma el pago.
  function webOrder(id: string, status: 'pendiente' | 'completada' | 'cancelada', quantity = 2) {
    w.db.insert('sales', {
      id,
      tenant_id: 'tenant_tienda',
      sale_number: `WEB-20261231-${id}`,
      cashier_id: 'tenant_tienda',
      total: 2500 * quantity,
      payment_method: 'transferencia',
      status,
    });
    w.db.insert('sale_items', {
      id: `${id}_item`,
      tenant_id: 'tenant_tienda',
      sale_id: id,
      product_id: 'prod_pan',
      quantity,
      unit_price: 2500,
      subtotal: 2500 * quantity,
    });
  }

  it('borrar un pedido web rechazado no repone stock que nunca se descontó', async () => {
    webOrder('w1', 'pendiente');
    // Rechazar = pasarlo a cancelada (Pedidos Web)
    expect((await w.call('PUT', '/api/sales/w1', { status: 'cancelada', payment_status: 'pendiente' })).status).toBe(200);
    expect(stockOf(w, 'prod_pan')).toBe(5);

    expect((await w.call('DELETE', '/api/sales/w1')).status).toBe(200);
    expect(stockOf(w, 'prod_pan')).toBe(5);
  });

  it('borrar un pedido web pendiente no toca el stock', async () => {
    webOrder('w2', 'pendiente');
    await w.call('DELETE', '/api/sales/w2');
    expect(stockOf(w, 'prod_pan')).toBe(5);
  });

  it('anular un pedido web ya confirmado sí devuelve el stock', async () => {
    webOrder('w3', 'completada');
    w.db.sqlite.exec(`UPDATE products SET stock = 3 WHERE id = 'prod_pan'`); // se descontó al confirmarlo
    await w.call('POST', '/api/sales/w3/anular');
    expect(stockOf(w, 'prod_pan')).toBe(5);
  });
});
