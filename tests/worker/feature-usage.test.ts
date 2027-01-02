/** Panel «Lo que más usan»: conteo por tienda y resumen del superadmin. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import { featureUsage, featureUsageAdmin } from '../../cloudflare-migration/src/routes/feature-usage';
import { FEATURES, colombiaDay, featureKey } from '../../cloudflare-migration/src/utils/feature-usage';
import { teamPermissionsMiddleware, toTeamMemberContext } from '../../cloudflare-migration/src/middleware/team-permissions';
import { OTHER_TENANT_ID, seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;
const cajera = toTeamMemberContext({ id: 'tm', role: 'cajero', permissions: '[]', full_name: 'Ana', email: 'a@b.co' });

async function call(method: string, url: string, who: { id: string; superadmin?: boolean; team?: boolean }, body?: unknown) {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: who.id, is_superadmin: !!who.superadmin } as never);
    if (who.team) c.set('teamMember' as never, cajera as never);
    await next();
  });
  app.use('/api/*', teamPermissionsMiddleware as never);
  app.route('/api/uso', featureUsage);
  app.route('/api/admin/uso', featureUsageAdmin);
  const res = await app.request(
    url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }, { DB: db }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
const abrir = (id: string, key: string, extra = {}) => call('POST', '/api/uso', { id, ...extra }, { key });

beforeEach(() => {
  db = new D1DatabaseFake();
  seed(db);
});

it('reconoce rutas con id y descarta lo que no se mide', () => {
  expect(featureKey('/dashboard/customers/cus_123?x=1')).toBe('/dashboard/customers/[id]');
  expect(featureKey('/dashboard/customers/new')).toBe('/dashboard/customers/new');
  expect(featureKey('/dashboard/subscription/success')).toBe('/dashboard/subscription');
  expect(featureKey('tool:calculadora')).toBe('tool:calculadora');
  for (const bad of ['/dashboard/admin/uso', '/otra', 'tool:x', 'toString', '', null, 5]) expect(featureKey(bad)).toBeNull();
});

it('el día cambia a medianoche de Colombia', () => {
  expect(colombiaDay(Date.parse('2027-01-02T04:59:00Z'))).toBe('2027-01-01');
  expect(colombiaDay(Date.parse('2027-01-02T05:00:00Z'))).toBe('2027-01-02');
});

it('todas las páginas del tendero están en la lista que se mide', () => {
  const root = join(__dirname, '../../app');
  const pages = (readdirSync(join(root, 'dashboard'), { recursive: true }) as string[])
    .filter((f) => /(^|\/)page\.tsx$/.test(f))
    .map((f) => `/dashboard/${f}`.replace(/\/page\.tsx$/, ''))
    .filter((p) => !/^\/dashboard\/(admin|superadmin|subscription)(\/|$)/.test(p));
  expect(pages.length).toBeGreaterThan(20);
  expect(pages.filter((p) => !(p in FEATURES))).toEqual([]);
});

it('cuenta por tienda, separa dueño y empleado, y ordena por número de tiendas', async () => {
  for (let i = 0; i < 5; i++) await abrir(TENANT_ID, '/dashboard/products');
  await abrir(TENANT_ID, '/dashboard/pos');
  expect((await abrir(TENANT_ID, '/dashboard/pos', { team: true })).status).toBe(200);
  await abrir(OTHER_TENANT_ID, '/dashboard/pos');
  await abrir(OTHER_TENANT_ID, '/inventada');
  await abrir('admin', '/dashboard/pos', { superadmin: true });

  const { json } = await call('GET', '/api/admin/uso?days=7', { id: 'admin', superadmin: true });
  expect(json.data.features[0]).toMatchObject({
    key: '/dashboard/pos', label: 'Punto de Venta', tool: false, stores: 2, days: 2, owner_opens: 2, team_opens: 1,
  });
  expect(json.data.features[1]).toMatchObject({ key: '/dashboard/products', stores: 1, owner_opens: 5 });
  expect(json.data.features).toHaveLength(Object.keys(FEATURES).length);
  expect(json.data.started_on).toBe(colombiaDay(Date.now()));
  expect(json.data.records.find((r: { label: string }) => r.label === 'Productos creados').stores).toBe(2);

  const una = await call('GET', `/api/admin/uso?store=${OTHER_TENANT_ID}`, { id: 'admin', superadmin: true });
  expect(una.json.data.features.filter((f: { stores: number }) => f.stores).map((f: { key: string }) => f.key)).toEqual(['/dashboard/pos']);
  expect(una.json.data.stores).toHaveLength(2);
});

it('solo el superadmin ve el resumen', async () => {
  expect((await call('GET', '/api/admin/uso', { id: TENANT_ID })).status).toBe(403);
});
