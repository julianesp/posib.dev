/** Aviso por WhatsApp al dueño cuando un empleado pide autorización. */
import { Hono } from 'hono';
import approvalRoutes from '../../cloudflare-migration/src/routes/approvals';
import whatsappRoutes from '../../cloudflare-migration/src/routes/whatsapp';
import { toTeamMemberContext } from '../../cloudflare-migration/src/middleware/team-permissions';
import { seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';

const cajera = toTeamMemberContext({ id: 'tm_ana', role: 'cajero', permissions: '[]', full_name: 'Ana', email: 'a@b.co' });
const realFetch = global.fetch;
let db: D1DatabaseFake;
let sent: Array<{ url: string; body: { to: string; template: { name: string; components: Array<{ parameters: Array<{ text: string }> }> } } }>;
let metaStatus = 200;

const call = async (method: string, url: string, body: unknown, opts: { member?: boolean; keys?: boolean } = {}) => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: TENANT_ID } as never);
    c.set('clerkUserId' as never, `clerk_${TENANT_ID}` as never);
    if (opts.member) c.set('teamMember' as never, cajera as never);
    await next();
  });
  app.route('/api/approvals', approvalRoutes);
  app.route('/api/whatsapp', whatsappRoutes);
  const res = await app.request(
    url,
    { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined },
    { DB: db, ...(opts.keys === false ? {} : { WHATSAPP_ALERTS_PHONE_ID: '999', WHATSAPP_ALERTS_TOKEN: 'tok' }) }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
};
const pedir = (keys?: boolean) =>
  call('POST', '/api/approvals', {
    method: 'PUT', path: '/api/products/prod_pan', body: { sale_price: 2000 }, reason: 'Bajó\nel precio',
  }, { member: true, keys });

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  seed(db);
  sent = [];
  metaStatus = 200;
  global.fetch = jest.fn(async (url: string, init: RequestInit) => {
    sent.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(metaStatus === 200 ? { messages: [{ id: 'm1' }] } : { error: { message: 'sin pago' } }), { status: metaStatus });
  }) as unknown as typeof fetch;
});
afterEach(() => { global.fetch = realFetch; });

it('solo avisa si el dueño lo encendió, a su celular y sin saltos de línea', async () => {
  await pedir();
  expect(sent).toHaveLength(0);

  expect((await call('PUT', '/api/whatsapp/owner-alerts', { phone: '601', enabled: true })).status).toBe(400);
  const on = await call('PUT', '/api/whatsapp/owner-alerts', { phone: '300 123 4567', enabled: true });
  expect(on.json.data).toMatchObject({ available: true, phone: '573001234567', enabled: true });

  await pedir();
  expect(sent).toHaveLength(1);
  expect(sent[0].url).toContain('/999/messages');
  expect(sent[0].body).toMatchObject({ to: '573001234567', template: { name: 'autorizacion_pendiente' } });
  expect(sent[0].body.template.components[0].parameters.map((p) => p.text)).toEqual([
    'Ana', 'Cambiar el producto «Pan tajado»: precio: $2.500 → $2.000', 'Bajó el precio',
  ]);

  await call('PUT', '/api/whatsapp/owner-alerts', { enabled: false });
  await pedir();
  expect(sent).toHaveLength(1);
});

it('si WhatsApp falla o no está configurado, la solicitud igual queda creada', async () => {
  await call('PUT', '/api/whatsapp/owner-alerts', { phone: '3001234567', enabled: true });
  metaStatus = 400;
  expect((await pedir()).status).toBe(201);
  expect((await call('GET', '/api/whatsapp/owner-alerts', null)).json.data.last_error).toBe('sin pago');
  sent = [];
  expect((await pedir(false)).status).toBe(201);
  expect(sent).toHaveLength(0);
});
