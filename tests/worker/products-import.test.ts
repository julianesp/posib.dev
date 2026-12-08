/**
 * Importar productos (POST /api/products/import, p. ej. el Excel de Siigo):
 * no borra ni reemplaza lo que ya hay, reconoce por código y, cuando a uno de
 * los dos le falta el código, por nombre (caso Cielo López: productos creados
 * a mano sin código que también vienen en Siigo).
 */
import { Hono } from 'hono';
import productsRoutes from '../../cloudflare-migration/src/routes/products';
import { normalizeProductName } from '../../cloudflare-migration/src/utils/normalize-name';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;

const importRows = async (products: unknown[], extra: Record<string, unknown> = {}, tenantId = 't_cielo') => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: tenantId } as never);
    await next();
  });
  app.route('/api/products', productsRoutes);
  const res = await app.request(
    '/api/products/import',
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ products, ...extra }) },
    { DB: db }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
};

const row = (barcode: string, name: string, sale_price = 5000, extra: Record<string, unknown> = {}) => ({
  barcode, name, sale_price, cost_price: 3000, stock: 10, ...extra,
});
const product = (id: string, name: string, extra: Record<string, unknown> = {}, tenant = 't_cielo') =>
  db.insert('products', { id, tenant_id: tenant, name, cost_price: 1000, sale_price: 2000, stock: 7, ...extra });
const get = (id: string) =>
  db.sqlite.prepare('SELECT name, barcode, stock, cost_price, sale_price FROM products WHERE id = ?').get(id);
const count = (tenant = 't_cielo') =>
  (db.sqlite.prepare('SELECT COUNT(*) n FROM products WHERE tenant_id = ?').get(tenant) as { n: number }).n;

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  for (const id of ['t_cielo', 't_otra']) {
    db.insert('user_profiles', { id, clerk_user_id: `clerk_${id}`, email: `${id}@x.co`, role: 'admin' });
  }
});

describe('normalizeProductName', () => {
  it('ignora tildes, mayúsculas, signos y separa "350ml"', () => {
    expect(normalizeProductName('Coca-Cola 350ml')).toBe(normalizeProductName('coca cola 350 ML'));
    expect(normalizeProductName('  Cámara   vigilancia ')).toBe('camara vigilancia');
  });
});

describe('importar productos', () => {
  it('un producto creado a mano sin código se reconoce por nombre: no se duplica y recibe el código de Siigo', async () => {
    product('p_huevos', 'Huevos');
    const { json } = await importRows([row('S-100', 'HUEVOS'), row('S-200', 'Arroz Diana 500 g')]);
    expect(json.data).toMatchObject({ created: 1, skipped: 1, matchedByName: 1 });
    expect(json.data.nameMatches).toEqual([{ code: 'S-100', name: 'HUEVOS', existing_name: 'Huevos', code_added: true }]);
    // No cambia nombre, precio, stock ni costo; solo queda con el código.
    expect(get('p_huevos')).toEqual({ name: 'Huevos', barcode: 'S-100', stock: 7, cost_price: 1000, sale_price: 2000 });
    expect(count()).toBe(2);

    // La siguiente importación ya lo encuentra por código.
    const again = await importRows([row('S-100', 'HUEVOS')]);
    expect(again.json.data).toMatchObject({ created: 0, skipped: 1, matchedByName: 0 });
  });

  it('con "actualizar existentes" el reconocido por nombre toma precio y nombre del archivo (stock y costo no)', async () => {
    product('p_lapiz', 'lapiceros');
    const { json } = await importRows([row('S-300', 'Lapiceros', 4000)], { update_existing: true });
    expect(json.data).toMatchObject({ updated: 1, matchedByName: 1, created: 0 });
    expect(get('p_lapiz')).toEqual({ name: 'Lapiceros', barcode: 'S-300', stock: 7, cost_price: 1000, sale_price: 4000 });
  });

  it('dos productos con códigos distintos son distintos aunque se llamen igual', async () => {
    product('p_tru', 'Trululu', { barcode: '7701' });
    const { json } = await importRows([row('S-400', 'TRULULU')]);
    expect(json.data).toMatchObject({ created: 1, matchedByName: 0 });
    expect(count()).toBe(2);
  });

  it('no se une por error con lo que creó una tanda anterior (mismo nombre, otro código de Siigo)', async () => {
    await importRows([row('S-1', 'Gomitas')]);
    const second = await importRows([row('S-2', 'Gomitas')]);
    expect(second.json.data).toMatchObject({ created: 1, matchedByName: 0 });
    expect(count()).toBe(2);
  });

  it('si en posib hay varios con ese nombre no adivina: lo crea aparte y lo reporta', async () => {
    product('a', 'Velas');
    product('b', 'velas');
    const { json } = await importRows([row('S-500', 'VELAS')]);
    expect(json.data.created).toBe(1);
    expect(json.data.ambiguous).toEqual([{ code: 'S-500', name: 'VELAS', count: 2 }]);
  });

  it('una fila sin código se reconoce por nombre aunque el de posib tenga código', async () => {
    product('p_cam', 'Cámara vigilancia', { barcode: '123' });
    const { json } = await importRows([row('', 'camara vigilancia')]);
    expect(json.data).toMatchObject({ created: 0, skipped: 1, matchedByName: 1 });
    expect(get('p_cam')).toMatchObject({ barcode: '123' });
  });

  it('un producto de posib se une con una sola fila del archivo', async () => {
    product('p_pan', 'Pan');
    const { json } = await importRows([row('', 'Pan'), row('', 'PAN')]);
    expect(json.data).toMatchObject({ matchedByName: 1, created: 1 });
  });

  it('no mira productos de otra tienda', async () => {
    product('ajeno', 'Huevos', {}, 't_otra');
    const { json } = await importRows([row('S-100', 'Huevos')]);
    expect(json.data).toMatchObject({ created: 1, matchedByName: 0 });
    expect(get('ajeno')).toMatchObject({ barcode: null });
  });

  it('dry_run dice lo que pasaría sin guardar nada (ni categorías)', async () => {
    product('p_huevos', 'Huevos');
    const { json } = await importRows(
      [row('S-100', 'Huevos'), row('S-200', 'Arroz', 2500, { category_name: 'Granos' })],
      { dry_run: true }
    );
    expect(json.data).toMatchObject({ created: 1, skipped: 1, matchedByName: 1, categoriesCreated: 1 });
    expect(count()).toBe(1);
    expect(get('p_huevos')).toMatchObject({ barcode: null });
    expect(db.sqlite.prepare('SELECT COUNT(*) n FROM categories').get()).toEqual({ n: 0 });
  });

  it('nunca borra los productos que no vienen en el archivo', async () => {
    product('p_solo', 'Solo en posib', { barcode: '999' });
    await importRows([row('S-1', 'Otro')]);
    expect(get('p_solo')).toMatchObject({ name: 'Solo en posib' });
  });
});
