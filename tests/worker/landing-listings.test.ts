/**
 * "Mostrar mi tienda en posib.dev" (/api/landing-listings, migración 039):
 * el tendero lo pide, le llega aviso por Telegram al superadmin, solo el
 * superadmin aprueba, y solo las aprobadas salen en /stats/landing-stores.
 */
import { Hono } from 'hono';
import landingRoutes from '../../cloudflare-migration/src/routes/landing-listings';
import statsRoutes from '../../cloudflare-migration/src/routes/stats';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;
let fetchMock: jest.Mock;

const call = async (method: string, url: string, body?: unknown, tenant: Record<string, unknown> = { id: 't_fruver' }) => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, tenant as never);
    c.set('clerkUserId' as never, 'clerk_x' as never);
    await next();
  });
  app.route('/api/landing-listings', landingRoutes);
  app.route('/stats', statsRoutes);
  const res = await app.request(
    url,
    { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) },
    { DB: db, TELEGRAM_BOT_TOKEN: 'bot-token' }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
};

const admin = { id: 't_admin', is_superadmin: true };

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ ok: true }) });
  global.fetch = fetchMock as unknown as typeof fetch;
  db = new D1DatabaseFake();
  for (const col of ['store_name TEXT', 'store_city TEXT', 'store_logo_url TEXT', 'deleted_at TEXT']) {
    try {
      db.sqlite.exec(`ALTER TABLE user_profiles ADD COLUMN ${col}`);
    } catch {
      /* ya existe */
    }
  }
  db.insert('user_profiles', {
    id: 't_admin', clerk_user_id: 'clerk_admin', email: 'admin@neurai.dev', full_name: 'Admin', role: 'admin',
    subscription_status: 'active', is_superadmin: 1, telegram_chat_id: '999',
  });
  db.insert('user_profiles', {
    id: 't_fruver', clerk_user_id: 'clerk_fruver', email: 'fruver@tienda.co', full_name: 'Doña Rosa', role: 'admin',
    subscription_status: 'active', store_name: 'Fruver La Esquina', store_city: 'Sibundoy',
  });
});

const telegramTexts = () =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).includes('api.telegram.org'))
    .map(([, init]) => JSON.parse((init as { body: string }).body).text as string);

describe('tiendas en la página de inicio', () => {
  it('sugiere el municipio guardado en Tienda online', async () => {
    const res = await call('GET', '/api/landing-listings/mine');
    expect(res.json.data).toMatchObject({ store_name: 'Fruver La Esquina', status: null, suggested_location: 'Sibundoy' });
  });

  it('pedirla deja la tienda pendiente y avisa al superadmin por Telegram', async () => {
    const res = await call('PUT', '/api/landing-listings/mine', { publish: true, location: 'Sibundoy, Putumayo' });
    expect(res.status).toBe(200);
    expect(res.json.data.status).toBe('pending');
    const texts = telegramTexts();
    expect(texts).toHaveLength(1);
    expect(texts[0]).toContain('Tienda por publicar');
    expect(texts[0]).toContain('Fruver La Esquina');
    // Aún no sale en la página de inicio
    expect((await call('GET', '/stats/landing-stores')).json.stores).toHaveLength(0);
  });

  it('exige municipio para pedirla', async () => {
    expect((await call('PUT', '/api/landing-listings/mine', { publish: true, location: ' ' })).status).toBe(400);
  });

  it('solo el superadmin aprueba; aprobada sale en la página de inicio', async () => {
    await call('PUT', '/api/landing-listings/mine', { publish: true, location: 'Sibundoy' });
    expect((await call('POST', '/api/landing-listings/admin/t_fruver', { action: 'approve' })).status).toBe(403);
    expect((await call('GET', '/api/landing-listings/admin')).status).toBe(403);

    const list = await call('GET', '/api/landing-listings/admin', undefined, admin);
    expect(list.json.data.map((l: { id: string }) => l.id)).toEqual(['t_fruver']);

    expect((await call('POST', '/api/landing-listings/admin/t_fruver', { action: 'approve' }, admin)).status).toBe(200);
    const pub = await call('GET', '/stats/landing-stores');
    expect(pub.json.stores).toEqual([{ id: 't_fruver', name: 'Fruver La Esquina', location: 'Sibundoy', image: null }]);
  });

  it('el tendero puede quitarla, y una tienda vencida no sale', async () => {
    await call('PUT', '/api/landing-listings/mine', { publish: true, location: 'Sibundoy' });
    await call('POST', '/api/landing-listings/admin/t_fruver', { action: 'approve' }, admin);

    db.sqlite.exec(`UPDATE user_profiles SET subscription_status = 'expired' WHERE id = 't_fruver'`);
    expect((await call('GET', '/stats/landing-stores')).json.stores).toHaveLength(0);
    db.sqlite.exec(`UPDATE user_profiles SET subscription_status = 'active' WHERE id = 't_fruver'`);

    await call('PUT', '/api/landing-listings/mine', { publish: false });
    expect((await call('GET', '/stats/landing-stores')).json.stores).toHaveLength(0);
  });

  it('descarta fotos que no son https', async () => {
    const res = await call('PUT', '/api/landing-listings/mine', {
      publish: true, location: 'Sibundoy', image_url: 'javascript:alert(1)',
    });
    expect(res.json.data.image_url).toBeNull();
  });
});
