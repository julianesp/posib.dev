/**
 * Precio online distinto del precio del local (migración 049): la tienda online
 * muestra y cobra el precio de venta + el aumento de la tienda, o el precio
 * online propio del producto. El punto de venta no cambia.
 */
import { Hono } from 'hono';
import storefrontRoutes from '../../cloudflare-migration/src/routes/storefront';
import productRoutes from '../../cloudflare-migration/src/routes/products';
import userProfileRoutes from '../../cloudflare-migration/src/routes/user-profiles';
import { D1DatabaseFake } from './helpers/d1-sqlite';
import { resetKnownColumns } from '../../cloudflare-migration/src/utils/table-columns';

const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();

function addStorefrontSchema(db: D1DatabaseFake) {
  const columns = [
    'store_slug TEXT', 'store_name TEXT', 'store_description TEXT', 'store_logo_url TEXT',
    'store_banner_url TEXT', 'store_banner_images TEXT', 'store_primary_color TEXT',
    'store_secondary_color TEXT', 'store_whatsapp TEXT', 'store_facebook TEXT', 'store_instagram TEXT',
    'store_address TEXT', 'store_city TEXT', 'store_phone TEXT', 'store_email TEXT',
    'store_enabled INTEGER DEFAULT 0', 'store_terms TEXT', 'store_shipping_enabled INTEGER DEFAULT 0',
    'store_pickup_enabled INTEGER DEFAULT 1', 'store_min_order REAL DEFAULT 0', 'store_nequi_number TEXT',
    'payment_qr_url TEXT', 'store_maps_url TEXT', 'has_store_addon INTEGER DEFAULT 0',
    'store_addon_expires_at TEXT', 'epayco_enabled INTEGER DEFAULT 0', 'epayco_public_key TEXT',
    'epayco_private_key TEXT', 'epayco_customer_id TEXT', 'gemini_api_key TEXT', 'ui_accent TEXT',
  ];
  for (const col of columns) {
    try {
      db.sqlite.exec(`ALTER TABLE user_profiles ADD COLUMN ${col}`);
    } catch {
      // ya existe en el esquema base
    }
  }
}

describe('precio de la tienda online', () => {
  let db: D1DatabaseFake;

  const app = () => {
    const a = new Hono();
    a.use('/api/products/*', async (c, next) => {
      c.set('tenant' as never, { id: 't_barrio' } as never);
      await next();
    });
    a.use('/api/user-profiles/*', async (c, next) => {
      c.set('tenant' as never, { id: 't_barrio', is_superadmin: false } as never);
      c.set('clerkUserId' as never, 'clerk_t_barrio' as never);
      c.set('userProfileId' as never, 't_barrio' as never);
      await next();
    });
    a.route('/api/storefront', storefrontRoutes);
    a.route('/api/products', productRoutes);
    a.route('/api/user-profiles', userProfileRoutes);
    return a;
  };

  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app().request(
      path,
      { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined },
      { DB: db }
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  };

  const setMarkup = (pct: number) =>
    db.sqlite.exec(`UPDATE user_profiles SET store_online_markup = ${pct} WHERE id = 't_barrio'`);

  const order = (items: { product_id: string; quantity: number }[]) =>
    call('POST', '/api/storefront/orders/barrio', {
      customer_name: 'Marta Gómez',
      customer_phone: '3109876543',
      delivery_method: 'pickup',
      items,
    });

  const prices = async () => {
    const { json } = await call('GET', '/api/storefront/products/barrio');
    return Object.fromEntries(json.data.map((p: { name: string; sale_price: number }) => [p.name, p.sale_price]));
  };

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    resetKnownColumns();
    db = new D1DatabaseFake();
    addStorefrontSchema(db);
    db.insert('user_profiles', {
      id: 't_barrio',
      clerk_user_id: 'clerk_t_barrio',
      email: 'barrio@tienda.co',
      role: 'admin',
      subscription_status: 'active',
      has_store_addon: 1,
      store_addon_expires_at: iso(20),
      store_slug: 'barrio',
      store_name: 'Tienda barrio',
      store_enabled: 1,
      store_nequi_number: '3001234567',
    });
    db.insert('products', { id: 'Gaseosa', tenant_id: 't_barrio', name: 'Gaseosa', cost_price: 2000, sale_price: 3000, stock: 10 });
    db.insert('products', { id: 'Arroz', tenant_id: 't_barrio', name: 'Arroz', cost_price: 3000, sale_price: 4500, stock: 10 });
  });

  it('sin aumento la tienda online cobra lo mismo que el local', async () => {
    expect(await prices()).toEqual({ Arroz: 4500, Gaseosa: 3000 });
  });

  it('con aumento el catálogo y el detalle muestran el precio online', async () => {
    setMarkup(10);
    expect(await prices()).toEqual({ Arroz: 5000, Gaseosa: 3300 }); // 4.950 → 5.000
    const { json } = await call('GET', '/api/storefront/product/barrio/Gaseosa');
    expect(json.data.sale_price).toBe(3300);
  });

  it('el precio online propio de un producto manda sobre el aumento', async () => {
    setMarkup(10);
    db.sqlite.exec(`UPDATE products SET online_price = 3800 WHERE id = 'Gaseosa'`);
    expect(await prices()).toEqual({ Arroz: 5000, Gaseosa: 3800 });
  });

  it('el pedido web cobra y guarda el precio online, con las ofertas encima', async () => {
    setMarkup(10);
    db.insert('offers', { id: 'o1', tenant_id: 't_barrio', product_id: 'Gaseosa', discount_percentage: 10, start_date: iso(-1), end_date: iso(1), is_active: 1 });
    const res = await order([{ product_id: 'Gaseosa', quantity: 2 }, { product_id: 'Arroz', quantity: 1 }]);
    expect(res.status).toBe(201);
    // Gaseosa 2 x 3.300 = 6.600 - 10 % = 5.940; Arroz 5.000
    expect(res.json.data).toMatchObject({ subtotal: 10940, total: 10940 });

    const items = db.sqlite
      .prepare(`SELECT product_id, unit_price, subtotal FROM sale_items WHERE sale_id = ? ORDER BY product_id`)
      .all(res.json.data.order_id);
    const sale = db.sqlite.prepare('SELECT price_list FROM sales WHERE id = ?').get(res.json.data.order_id) as { price_list: number };
    expect(sale.price_list).toBe(2); // la tienda online vende con la Lista 2
    expect(items.map((i) => ({ ...i }))).toEqual([
      { product_id: 'Arroz', unit_price: 5000, subtotal: 5000 },
      { product_id: 'Gaseosa', unit_price: 3300, subtotal: 5940 },
    ]);
  });

  it('sin la migración 049 (columnas que no existen) cobra el precio del local sin fallar', async () => {
    db.sqlite.exec('ALTER TABLE products DROP COLUMN online_price');
    db.sqlite.exec('ALTER TABLE user_profiles DROP COLUMN store_online_markup');
    db.sqlite.exec('ALTER TABLE sales DROP COLUMN price_list');
    expect(await prices()).toEqual({ Arroz: 4500, Gaseosa: 3000 });
    expect((await call('GET', '/api/storefront/product/barrio/Arroz')).json.data.sale_price).toBe(4500);
    const res = await order([{ product_id: 'Arroz', quantity: 2 }]);
    expect(res.status).toBe(201);
    expect(res.json.data.total).toBe(9000);
  });

  it('el producto guarda su precio online propio y vacío lo quita', async () => {
    const created = await call('POST', '/api/products', { name: 'Leche', sale_price: 4000, online_price: '4600' });
    expect(created.status).toBe(201);
    expect(created.json.data.online_price).toBe(4600);

    const cleared = await call('PUT', `/api/products/${created.json.data.id}`, { online_price: '' });
    expect(cleared.json.data.online_price).toBeNull();
    expect(cleared.json.data.sale_price).toBe(4000);
  });

  it('crear un producto sin precio online funciona aunque la columna no exista', async () => {
    db.sqlite.exec('ALTER TABLE products DROP COLUMN online_price');
    const created = await call('POST', '/api/products', { name: 'Pan', sale_price: 500 });
    expect(created.status).toBe(201);
  });

  it('el tendero guarda el aumento en su perfil (entre 0 y 100 %)', async () => {
    const ok = await call('PUT', '/api/user-profiles/t_barrio', { store_online_markup: '12.5' });
    expect(ok.status).toBe(200);
    expect(ok.json.data.store_online_markup).toBe(12.5);

    await call('PUT', '/api/user-profiles/t_barrio', { store_online_markup: 900 });
    const row = db.sqlite.prepare(`SELECT store_online_markup FROM user_profiles WHERE id = 't_barrio'`).get() as {
      store_online_markup: number;
    };
    expect(row.store_online_markup).toBe(100);
  });
});
