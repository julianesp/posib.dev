/** Conectar el WhatsApp de la tienda cuando Meta no manda el número (coexistencia). */
import { webcrypto } from 'node:crypto';
import { Hono } from 'hono';
import whatsappRoutes from '../../cloudflare-migration/src/routes/whatsapp';
import { seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';

if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

const realFetch = global.fetch;
let db: D1DatabaseFake;
let phones: unknown[];
let urls: string[];

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  db = new D1DatabaseFake();
  seed(db);
  urls = [];
  global.fetch = jest.fn(async (url: string) => {
    urls.push(String(url));
    const body = String(url).includes('oauth/access_token') ? { access_token: 'tok' }
      : String(url).includes('/phone_numbers') ? { data: phones }
      : String(url).includes('message_templates') ? { data: [], status: 'PENDING' }
      : { success: true, display_phone_number: '+57 300 1234567' };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
});
afterEach(() => { global.fetch = realFetch; });

async function conectar(body: object) {
  const app = new Hono();
  app.use('*', async (c, next) => { c.set('tenant' as never, { id: TENANT_ID } as never);
    c.set('clerkUserId' as never, `clerk_${TENANT_ID}` as never);
    await next();
  });
  app.route('/', whatsappRoutes);
  const res = await app.request('/connect', { method: 'POST', body: JSON.stringify({ code: 'abc', waba_id: '86008437', ...body }) }, {
    DB: db, WHATSAPP_PUBLIC: '1', META_APP_ID: '1', META_APP_SECRET: 's', WHATSAPP_TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'),
  });
  return res.status;
}
const guardado = () => db.get<{ phone_number_id: string }>('SELECT phone_number_id FROM whatsapp_connections');

it('busca el número en la cuenta, prefiere el de la app y no lo vuelve a registrar', async () => {
  phones = [{ id: '11111111' }, { id: '22222222', is_on_biz_app: true }];
  expect(await conectar({ coexistence: true })).toBeLessThan(300);
  expect(guardado()?.phone_number_id).toBe('22222222');
  expect(urls.some((u) => u.includes('/register'))).toBe(false);
});

it('si hay varios y no se sabe cuál es, no conecta ninguno', async () => {
  phones = [{ id: '11111111' }, { id: '22222222' }];
  expect(await conectar({ coexistence: true })).toBe(502);
  expect(guardado()).toBeFalsy();
});

it('con un número nuevo sigue siendo obligatorio', async () => {
  phones = [{ id: '11111111' }];
  expect(await conectar({ coexistence: false })).toBe(400);
});
