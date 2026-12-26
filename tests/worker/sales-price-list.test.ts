/**
 * Listas de precios (migración 050): la venta guarda con qué lista se vendió
 * (1 local, 2 por fuera). Los precios cobrados son los de cada línea.
 */
import { createWorker, seed } from './helpers/worker-app';
import { resetKnownColumns } from '../../cloudflare-migration/src/utils/table-columns';

type Worker = ReturnType<typeof createWorker>;
let w: Worker;

const sell = (body: Record<string, unknown> = {}) =>
  w.call('POST', '/api/sales', {
    total: 5500,
    payment_method: 'efectivo',
    items: [{ product_id: 'prod_gaseosa', quantity: 2, unit_price: 2750, subtotal: 5500 }],
    ...body,
  });

const savedList = (id: string) =>
  w.db.get<{ price_list: number | null }>('SELECT price_list FROM sales WHERE id = ?', id)!.price_list;

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  resetKnownColumns();
  w = createWorker();
  seed(w.db);
});

describe('lista de precios de la venta', () => {
  it('guarda la Lista 2 con los precios que se cobraron', async () => {
    const { status, json } = await sell({ price_list: 2 });
    expect(status).toBe(201);
    expect(savedList(json.data.id)).toBe(2);
    const item = w.db.get<{ unit_price: number }>('SELECT unit_price FROM sale_items WHERE sale_id = ?', json.data.id)!;
    expect(item.unit_price).toBe(2750);
  });

  it('sin lista o con un valor raro queda en Lista 1', async () => {
    expect(savedList((await sell()).json.data.id)).toBe(1);
    expect(savedList((await sell({ price_list: 'x' })).json.data.id)).toBe(1);
  });

  it('sin la migración 050 la venta se guarda igual', async () => {
    w.db.sqlite.exec('ALTER TABLE sales DROP COLUMN price_list');
    const { status } = await sell({ price_list: 2 });
    expect(status).toBe(201);
  });
});
