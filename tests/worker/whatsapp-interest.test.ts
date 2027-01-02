/** Pregunta de interés por los recordatorios automáticos de WhatsApp. */
import { Hono } from 'hono';
import whatsappRoutes from '../../cloudflare-migration/src/routes/whatsapp';
import { whatsappInterestAdmin } from '../../cloudflare-migration/src/routes/whatsapp-interest';
import { OTHER_TENANT_ID, seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';

const realFetch = global.fetch;
let db: D1DatabaseFake;
let telegram: string[];

async function call(method: string, url: string, who: { id?: string; clerk?: string; superadmin?: boolean } = {}, body?: unknown) {
  const id = who.id ?? TENANT_ID;
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id, is_superadmin: !!who.superadmin } as never);
    c.set('clerkUserId' as never, (who.clerk ?? `clerk_${id}`) as never);
    await next();
  });
  app.route('/api/whatsapp', whatsappRoutes);
  app.route('/api/admin/whatsapp-interest', whatsappInterestAdmin);
  const res = await app.request(
    url,
    { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined },
    { DB: db, TELEGRAM_BOT_TOKEN: 'tg' }
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
const responder = (answer: string, who = {}) => call('PUT', '/api/whatsapp/interest', who, { answer });
const respuesta = async () => (await call('GET', '/api/whatsapp/interest')).json.data.answer;

beforeEach(() => {
  db = new D1DatabaseFake();
  seed(db);
  db.insert('user_profiles', {
    id: 'admin', clerk_user_id: 'clerk_admin', email: 'x@y.co', role: 'admin',
    is_superadmin: 1, telegram_chat_id: '77', telegram_enabled: 1,
  });
  telegram = [];
  global.fetch = jest.fn(async (_url: string, init: RequestInit) => {
    telegram.push(String(init.body));
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  }) as unknown as typeof fetch;
});
afterEach(() => { global.fetch = realFetch; });

it('guarda el sí, avisa una sola vez y cerrar el aviso después no lo borra', async () => {
  expect(await respuesta()).toBeNull();
  expect((await responder('yes')).status).toBe(200);
  await responder('yes');
  await responder('closed');
  expect(await respuesta()).toBe('yes');
  expect(telegram).toHaveLength(1);
});

it('decir que no o cerrar no avisa; después puede cambiar a sí', async () => {
  await responder('closed');
  expect(await respuesta()).toBe('closed');
  await responder('no');
  expect(await respuesta()).toBe('no');
  expect(telegram).toHaveLength(0);
  await responder('yes');
  expect(telegram).toHaveLength(1);
});

it('un empleado no responde por la tienda y no se aceptan otras respuestas', async () => {
  expect((await responder('yes', { clerk: 'clerk_cajera' })).status).toBe(403);
  expect((await responder('tal vez')).status).toBe(400);
  expect(await respuesta()).toBeNull();
});

it('solo el superadmin ve las respuestas, también de quien no ha contestado', async () => {
  await responder('yes');
  expect((await call('GET', '/api/admin/whatsapp-interest')).status).toBe(403);
  const { json } = await call('GET', '/api/admin/whatsapp-interest', { id: 'admin', superadmin: true });
  const answers = Object.fromEntries(json.data.map((r: { id: string; answer: string | null }) => [r.id, r.answer]));
  expect(answers).toEqual({ [TENANT_ID]: 'yes', [OTHER_TENANT_ID]: null });
});
