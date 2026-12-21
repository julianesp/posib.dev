/**
 * Permisos de empleados revisados en el Worker (middleware/team-permissions.ts):
 * un cajero no puede hacer por la API lo que la pantalla no le deja hacer.
 */
import { createWorker, seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';
import { Hono } from 'hono';
import {
  teamPermissionsMiddleware,
  toTeamMemberContext,
} from '../../cloudflare-migration/src/middleware/team-permissions';

const cajera = toTeamMemberContext({
  id: 'tm_ana',
  role: 'cajero',
  permissions: JSON.stringify([]), // invitación vieja: toma los permisos por defecto del rol
  full_name: 'Ana Cajera',
  email: 'ana@correo.com',
});

const item = (product_id: string, quantity: number, unit_price = 2500) => ({
  product_id, quantity, unit_price, subtotal: unit_price * quantity,
});

let db: D1DatabaseFake;
const asOwner = () => createWorker(TENANT_ID, db);
const asCajera = () => createWorker(TENANT_ID, db, cajera);

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  seed(db);
});

describe('cajero', () => {
  it('puede vender, y la venta queda a su nombre', async () => {
    const { status, json } = await asCajera().call('POST', '/api/sales', {
      total: 2500, payment_method: 'efectivo', items: [item('prod_pan', 1)],
    });

    expect(status).toBe(201);
    expect(json.data).toMatchObject({ team_member_id: 'tm_ana', cashier_name: 'Ana Cajera' });
  });

  it('no puede ponerse otro nombre en la venta desde el POS', async () => {
    const { json } = await asCajera().call('POST', '/api/sales', {
      total: 2500, payment_method: 'efectivo', items: [item('prod_pan', 1)],
      cashier_name: 'Otra persona', team_member_id: 'tm_otro',
    });
    expect(json.data).toMatchObject({ team_member_id: 'tm_ana', cashier_name: 'Ana Cajera' });
  });

  it('ve el historial de ventas y los productos', async () => {
    expect((await asCajera().call('GET', '/api/sales')).status).toBe(200);
    expect((await asCajera().call('GET', '/api/products')).status).toBe(200);
  });

  it('no puede borrar ni editar ventas', async () => {
    const { json } = await asOwner().call('POST', '/api/sales', {
      total: 2500, payment_method: 'efectivo', items: [item('prod_pan', 1)],
    });

    const del = await asCajera().call('DELETE', `/api/sales/${json.data.id}`);
    expect(del.status).toBe(403);
    expect(del.json.error).toMatch(/autorización del dueño/);
    expect(del.json.can_request_approval).toBe(true);
    expect((await asCajera().call('PUT', `/api/sales/${json.data.id}`, { notes: 'x' })).status).toBe(403);
    expect((await asOwner().call('GET', `/api/sales/${json.data.id}`)).status).toBe(200);
  });

  it('no puede cambiar precios, crear ni borrar productos', async () => {
    expect((await asCajera().call('PUT', '/api/products/prod_pan', { sale_price: 1 })).status).toBe(403);
    expect((await asCajera().call('POST', '/api/products', { name: 'X' })).status).toBe(403);
    expect((await asCajera().call('DELETE', '/api/products/prod_pan')).status).toBe(403);
    expect(db.get<{ sale_price: number }>('SELECT sale_price FROM products WHERE id = ?', 'prod_pan')!.sale_price).toBe(2500);
  });

  it('no puede editar clientes (deuda, cupo, puntos): lo puede pedir al dueño', async () => {
    const res = await asCajera().call('PUT', '/api/customers/cli_pedro', { current_debt: 0 });
    expect(res.status).toBe(403);
    expect(res.json.can_request_approval).toBe(true);
    expect(db.get<{ current_debt: number }>('SELECT current_debt FROM customers WHERE id = ?', 'cli_pedro')!.current_debt).toBe(30000);
  });

  it('no puede unir clientes', async () => {
    expect((await asCajera().call('POST', '/api/customers/cli_rosa/merge', { source_id: 'cli_pedro' })).status).toBe(403);
  });

  it('puede crear clientes', async () => {
    const res = await asCajera().call('POST', '/api/customers', { name: 'Cliente nuevo' });
    expect(res.status).toBe(201);
  });

  it('al vender fiado, el servidor le suma la deuda al cliente (sin editar el cliente)', async () => {
    const res = await asCajera().call('POST', '/api/sales', {
      total: 5000, payment_method: 'credito', customer_id: 'cli_pedro', items: [item('prod_pan', 2)],
    });
    expect(res.status).toBe(201);
    expect(db.get<{ current_debt: number }>('SELECT current_debt FROM customers WHERE id = ?', 'cli_pedro')!.current_debt).toBe(35000);
  });

  it('no puede vender por debajo del precio ni inventar descuentos', async () => {
    const barato = await asCajera().call('POST', '/api/sales', {
      total: 100, payment_method: 'efectivo', items: [item('prod_pan', 1, 100)],
    });
    expect(barato.status).toBe(403);
    expect(barato.json.error).toMatch(/Pan tajado a \$100/);
    expect(barato.json.can_request_approval).toBe(true);

    const descuento = await asCajera().call('POST', '/api/sales', {
      total: 500, discount: 2000, payment_method: 'efectivo', items: [item('prod_pan', 1)],
    });
    expect(descuento.status).toBe(403);

    const totalFalso = await asCajera().call('POST', '/api/sales', {
      total: 10, payment_method: 'efectivo', items: [item('prod_pan', 1)],
    });
    expect(totalFalso.status).toBe(403);

    expect(db.get<{ n: number }>('SELECT COUNT(*) AS n FROM sales')!.n).toBe(0);
    expect(db.get<{ stock: number }>('SELECT stock FROM products WHERE id = ?', 'prod_pan')!.stock).toBe(5);
  });

  it('no puede fiar por encima del cupo del cliente', async () => {
    // Rosa tiene cupo de 100.000 y no debe nada: 20 gaseosas (50.000) sí; 41 no.
    db.sqlite.exec(`UPDATE customers SET current_debt = 60000 WHERE id = 'cli_rosa'`);
    const res = await asCajera().call('POST', '/api/sales', {
      total: 50000, payment_method: 'credito', customer_id: 'cli_rosa', items: [item('prod_gaseosa', 20)],
    });
    expect(res.status).toBe(403);
    expect(res.json.error).toMatch(/cupo/);
  });

  it('el canje de puntos: 100 puntos dan hasta 10 % y se descuentan en el servidor', async () => {
    db.sqlite.exec(`UPDATE customers SET loyalty_points = 150 WHERE id = 'cli_rosa'`);
    const res = await asCajera().call('POST', '/api/sales', {
      total: 22500, discount: 2500, points_redeemed: 100, payment_method: 'efectivo',
      customer_id: 'cli_rosa', items: [item('prod_gaseosa', 10)],
    });
    expect(res.status).toBe(201);
    // 150 − 100 canjeados + 5 ganados (compra de 22.500)
    expect(db.get<{ loyalty_points: number }>('SELECT loyalty_points FROM customers WHERE id = ?', 'cli_rosa')!.loyalty_points).toBe(55);
  });

  it('no puede borrar movimientos de caja', async () => {
    expect((await asCajera().call('DELETE', '/api/cash-sessions/caja1/movements/mov1')).status).toBe(403);
  });

  it('no puede borrar clientes', async () => {
    expect((await asCajera().call('DELETE', '/api/customers/cli_rosa')).status).toBe(403);
  });
});

describe('dueño', () => {
  it('no pasa por los permisos de empleado y sus ventas no llevan nombre de empleado', async () => {
    const { status, json } = await asOwner().call('POST', '/api/sales', {
      total: 2500, payment_method: 'efectivo', items: [item('prod_pan', 1)],
    });
    expect(status).toBe(201);
    expect(json.data.team_member_id).toBeNull();
    expect((await asOwner().call('DELETE', `/api/sales/${json.data.id}`)).status).toBe(200);
  });
});

describe('empleado con rol admin', () => {
  const admin = toTeamMemberContext({ id: 'tm_jefe', role: 'admin', permissions: '[]', full_name: null, email: 'jefe@correo.com' });

  it('puede borrar ventas y editar productos', async () => {
    const w = createWorker(TENANT_ID, db, admin);
    const { json } = await w.call('POST', '/api/sales', {
      total: 2500, payment_method: 'efectivo', items: [item('prod_pan', 1)],
    });
    expect(json.data.cashier_name).toBe('jefe@correo.com'); // sin nombre → correo
    expect((await w.call('DELETE', `/api/sales/${json.data.id}`)).status).toBe(200);
    expect((await w.call('PUT', '/api/products/prod_pan', { sale_price: 2600 })).status).toBe(200);
  });

  it('tampoco puede importar ventas (solo el dueño)', async () => {
    const w = createWorker(TENANT_ID, db, admin);
    expect((await w.call('POST', '/api/sales/import', { invoices: [] })).status).toBe(403);
  });
});

describe('rutas solo del dueño y reglas generales', () => {
  function appFor(member: ReturnType<typeof toTeamMemberContext>) {
    const app = new Hono();
    app.use('*', async (c, next) => { c.set('teamMember' as never, member as never); await next(); });
    app.use('/api/*', teamPermissionsMiddleware as never);
    app.all('*', (c) => c.json({ ok: true }));
    return (method: string, url: string, body?: unknown) =>
      app.request(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined || method === 'GET' ? undefined : JSON.stringify(body),
      }).then((r: Response) => r.status);
  }
  const admin = toTeamMemberContext({ id: 'tm_jefe', role: 'admin', permissions: '[]', email: 'j@c.com' });

  it.each([
    ['POST', '/api/team-invitations'],
    ['PUT', '/api/team-invitations/tm_ana'],
    ['GET', '/api/team-invitations'],
    ['GET', '/api/partnership'],
    ['GET', '/api/referrals/me'],
    ['POST', '/api/referrals/claim'],
    ['GET', '/api/fe-config'],
    ['POST', '/api/payment-transactions'],
  ])('%s %s: ni la cajera ni un empleado admin', async (method, url) => {
    expect(await appFor(cajera)(method, url, { store_name: 'x' })).toBe(403);
    expect(await appFor(admin)(method, url, { store_name: 'x' })).toBe(403);
  });

  it('cualquiera puede consultar su propia membresía', async () => {
    expect(await appFor(cajera)('GET', '/api/team-members/me')).toBe(200);
  });

  it('la configuración de la tienda: el empleado admin sí, la cajera no', async () => {
    expect(await appFor(admin)('PUT', '/api/user-profiles/tenant_tienda', { store_name: 'x' })).toBe(200);
    expect(await appFor(cajera)('PUT', '/api/user-profiles/tenant_tienda', { store_name: 'x' })).toBe(403);
  });

  it('ningún empleado toca la suscripción ni el periodo de prueba (podría dejar vencida la tienda)', async () => {
    expect(await appFor(cajera)('PUT', '/api/user-profiles/tenant_tienda', { subscription_status: 'expired' })).toBe(403);
    expect(await appFor(admin)('PUT', '/api/user-profiles/tenant_tienda', { subscription_status: 'expired' })).toBe(403);
    expect(await appFor(admin)('PUT', '/api/user-profiles/tenant_tienda', { trial_end_date: '2020-01-01' })).toBe(403);
  });

  it('escritura sin regla: solo el rol admin; lectura sin regla: todos', async () => {
    expect(await appFor(cajera)('POST', '/api/algo-nuevo')).toBe(403);
    expect(await appFor(admin)('POST', '/api/algo-nuevo')).toBe(200);
    expect(await appFor(cajera)('GET', '/api/algo-nuevo')).toBe(200);
  });

  it('la cajera puede abrir y cerrar caja', async () => {
    expect(await appFor(cajera)('POST', '/api/cash-sessions/open')).toBe(200);
  });

  it('una cajera sin el permiso de reportes no ve las estadísticas', async () => {
    const soloVende = toTeamMemberContext({ id: 'tm_x', role: 'custom', permissions: '["access_pos","process_sales"]', email: 'x@c.com' });
    expect(await appFor(soloVende)('GET', '/api/analytics/summary')).toBe(403);
    expect(await appFor(soloVende)('POST', '/api/sales')).toBe(200);
  });
});

describe('GET /api/team-members/me', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const teamRoutes = require('../../cloudflare-migration/src/routes/team-invitations').default;

  it('devuelve el empleado con sus permisos (antes /:id capturaba "me" y el menú salía vacío)', async () => {
    db.insert('team_members', {
      id: 'tm_ana', tenant_id: TENANT_ID, owner_id: TENANT_ID, clerk_user_id: 'clerk_ana',
      email: 'ana@correo.com', full_name: 'Ana', role: 'cajero',
      permissions: JSON.stringify(['access_pos', 'process_sales']),
      status: 'active', invitation_status: 'accepted',
    });
    const app = new Hono();
    app.use('*', async (c, next) => {
      c.set('tenant' as never, { id: TENANT_ID } as never);
      c.set('clerkUserId' as never, 'clerk_ana' as never);
      await next();
    });
    app.route('/api/team-members', teamRoutes);

    const res = await app.request('/api/team-members/me', {}, { DB: db });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toMatchObject({ id: 'tm_ana', role: 'cajero', permissions: ['access_pos', 'process_sales'] });
  });
});

describe('GET /api/user-profiles como empleado', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const profileRoutes = require('../../cloudflare-migration/src/routes/user-profiles').default;

  it('recibe el perfil de la tienda (el POS lo necesita para cobrar) sin llaves ni secretos', async () => {
    const app = new Hono();
    app.use('*', async (c, next) => {
      c.set('tenant' as never, { id: TENANT_ID } as never);
      c.set('clerkUserId' as never, 'clerk_ana' as never);
      c.set('teamMember' as never, cajera as never);
      await next();
    });
    app.route('/api/user-profiles', profileRoutes);

    const res = await app.request('/api/user-profiles', {}, { DB: db });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data).toMatchObject({ id: TENANT_ID, email: `${TENANT_ID}@posib.dev`, is_superadmin: false });
    expect(json.data).not.toHaveProperty('clerk_user_id');
  });
});
