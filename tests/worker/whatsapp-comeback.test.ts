/**
 * "Te extrañamos": saludo automático por WhatsApp a los clientes que dejaron de venir.
 */
import { webcrypto } from 'node:crypto';
import { Hono } from 'hono';
import { encryptSecret } from '../../cloudflare-migration/src/utils/whatsapp';
import {
  buildComebackParams,
  cleanComebackDays,
  cleanComebackNote,
  COMEBACK_TEMPLATE,
  DEFAULT_COMEBACK_NOTE,
  MAX_PER_DAY,
  parseDbDate,
  pickComebackTargets,
  renderComebackMessage,
  runWhatsAppComeback,
  sendComebackMessages,
} from '../../cloudflare-migration/src/utils/whatsapp-comeback';
import whatsappRoutes from '../../cloudflare-migration/src/routes/whatsapp';
import { createWorker, seed, TENANT_ID, OTHER_TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';

if (!globalThis.crypto?.subtle) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).crypto = webcrypto;
}

const KEY = Buffer.alloc(32, 7).toString('base64');
// Martes 16 de diciembre de 2026, 10 a.m. en Colombia (15:00 UTC).
const TUESDAY = new Date('2026-12-16T15:00:00Z');
const SUNDAY = new Date('2026-12-20T15:00:00Z');

describe('lógica pura', () => {
  it('lee fechas de D1 en UTC y en ISO', () => {
    expect(parseDbDate('2026-12-01 03:00:00')?.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(parseDbDate('2026-12-01T03:00:00.000Z')?.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(parseDbDate('no es fecha')).toBeNull();
    expect(parseDbDate(null)).toBeNull();
  });

  it('valida los días (7 a 60) y la frase (80 letras, sin saltos de línea)', () => {
    expect(cleanComebackDays(15)).toBe(15);
    expect(cleanComebackDays('20')).toBe(20);
    expect(cleanComebackDays(6)).toBeNull();
    expect(cleanComebackDays(61)).toBeNull();
    expect(cleanComebackDays(10.5)).toBeNull();
    expect(cleanComebackNote('  Hoy hay\npan   fresco. ')).toBe('Hoy hay pan fresco.');
    expect(cleanComebackNote('   ')).toBeNull();
    expect(cleanComebackNote(null)).toBeNull();
    expect(cleanComebackNote('a'.repeat(81))).toBeUndefined();
  });

  it('arma el mensaje con el primer nombre, la tienda y la frase', () => {
    const params = buildComebackParams({ customerName: 'Rosa  María', storeName: 'Tienda\nDon José', note: null });
    expect(params).toEqual(['Rosa', 'Tienda Don José', DEFAULT_COMEBACK_NOTE]);
    expect(renderComebackMessage(params)).toBe(
      `Hola Rosa, te saluda Tienda Don José. Hace días no te vemos y te extrañamos. ${DEFAULT_COMEBACK_NOTE} ` +
        'Si no quieres recibir más mensajes, respóndenos NO.'
    );
    expect(buildComebackParams({ customerName: 'Luis', storeName: 'T', note: 'Llegó el pan.' })[2]).toBe('Llegó el pan.');
  });

  it('la plantilla es de publicidad y no termina en una variable (Meta lo exige)', () => {
    expect(COMEBACK_TEMPLATE.category).toBe('MARKETING');
    expect(COMEBACK_TEMPLATE.body.trim().endsWith('}}')).toBe(false);
    expect(COMEBACK_TEMPLATE.example).toHaveLength(3);
  });

  it('escoge a quien lleva entre 15 y 45 días sin venir, los más recientes primero', () => {
    const c = (id: string, last: string | null, phone: string | null = '3001234567') => ({ id, name: id, phone, last_sale_at: last });
    const targets = pickComebackTargets(
      [
        c('hace14', '2026-12-02 15:00:00'),
        c('hace15', '2026-12-01 15:00:00'),
        c('hace30', '2026-11-16T15:00:00.000Z'),
        c('hace45', '2026-11-01 15:00:00'),
        c('hace46', '2026-10-31 15:00:00'),
        c('fijo', '2026-12-01 15:00:00', '6012345678'),
        c('sinVenta', null),
      ],
      15,
      TUESDAY
    );
    expect(targets.map((t) => t.id)).toEqual(['hace15', 'hace30', 'hace45']);
    expect(targets[0]).toMatchObject({ to: '573001234567', lastSaleOn: '2026-12-01', daysSince: 15 });
  });

  it('cuenta los días en fecha de Colombia (una compra a las 9 p. m. es de ese día)', () => {
    // 1 dic 21:00 en Colombia = 2 dic 02:00 UTC.
    const [t] = pickComebackTargets([{ id: 'a', name: 'A', phone: '3001234567', last_sale_at: '2026-12-02 02:00:00' }], 15, TUESDAY);
    expect(t).toMatchObject({ lastSaleOn: '2026-12-01', daysSince: 15 });
  });
});

describe('envío desde el cron', () => {
  let db: D1DatabaseFake;
  let fetchMock: jest.Mock;
  const env = () => ({ DB: db, WHATSAPP_TOKEN_KEY: KEY }) as never;

  const connect = async (extra: Record<string, unknown> = {}) =>
    db.insert('whatsapp_connections', {
      user_profile_id: TENANT_ID,
      waba_id: '111',
      phone_number_id: '222',
      access_token_enc: await encryptSecret('tok', KEY),
      template_status: 'APPROVED',
      enabled: 1,
      comeback_enabled: 1,
      comeback_days: 15,
      comeback_template_status: 'APPROVED',
      ...extra,
    });
  const conn = () => db.get<Record<string, unknown>>('SELECT * FROM whatsapp_connections WHERE user_profile_id = ?', TENANT_ID);

  const customer = (id: string, extra: Record<string, unknown> = {}) =>
    db.insert('customers', {
      id,
      tenant_id: TENANT_ID,
      name: 'Doña Rosa',
      phone: '3001234567',
      whatsapp_promo_opt_in: 1,
      ...extra,
    });
  const sale = (id: string, customerId: string, createdAt: string, extra: Record<string, unknown> = {}) =>
    db.insert('sales', {
      id,
      tenant_id: TENANT_ID,
      sale_number: id,
      cashier_id: TENANT_ID,
      customer_id: customerId,
      subtotal: 5000,
      total: 5000,
      payment_method: 'efectivo',
      status: 'completada',
      created_at: createdAt,
      ...extra,
    });

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    db = new D1DatabaseFake();
    seed(db);
    fetchMock = jest.fn(async () => new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }));
    global.fetch = fetchMock as never;
  });

  it('saluda desde el número del tendero al cliente que aceptó y lleva 15 días sin venir', async () => {
    await connect({ comeback_note: 'Hoy hay pan fresco.' });
    customer('cli_marta');
    sale('s1', 'cli_marta', '2026-11-20 15:00:00');
    sale('s2', 'cli_marta', '2026-12-01 15:00:00');

    const r = await sendComebackMessages(env(), conn(), 'Tienda Don José', TUESDAY);
    expect(r).toEqual({ sent: 1, failed: 0 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/222/messages');
    expect(init.headers.Authorization).toBe('Bearer tok');
    const body = JSON.parse(init.body);
    expect(body.to).toBe('573001234567');
    expect(body.template.name).toBe('te_extranamos');
    expect(body.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual([
      'Doña',
      'Tienda Don José',
      'Hoy hay pan fresco.',
    ]);
    expect(db.get('SELECT status, last_sale_on, days_since FROM whatsapp_comeback_log')).toEqual({
      status: 'sent',
      last_sale_on: '2026-12-01',
      days_since: 15,
    });
  });

  it('una sola vez por ausencia; si vuelve a comprar y se va otra vez, se le escribe de nuevo', async () => {
    await connect();
    customer('cli_marta');
    sale('s1', 'cli_marta', '2026-12-01 15:00:00');
    await sendComebackMessages(env(), conn(), 'T', TUESDAY);
    const nextDay = new Date('2026-12-17T15:00:00Z');
    expect(await sendComebackMessages(env(), conn(), 'T', nextDay)).toEqual({ sent: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    sale('s2', 'cli_marta', '2026-12-18 15:00:00');
    const later = new Date('2027-01-02T15:00:00Z'); // 15 días después de la compra nueva
    expect(await sendComebackMessages(env(), conn(), 'T', later)).toEqual({ sent: 1, failed: 0 });
  });

  it.each([
    ['sin permiso de saludos', { whatsapp_promo_opt_in: 0 }, '2026-12-01 15:00:00', TUESDAY],
    ['sin celular', { phone: null }, '2026-12-01 15:00:00', TUESDAY],
    ['apenas 14 días', {}, '2026-12-02 15:00:00', TUESDAY],
    ['se fue hace mucho (más del triple)', {}, '2026-10-01 15:00:00', TUESDAY],
    ['domingo', {}, '2026-12-05 15:00:00', SUNDAY],
  ])('no saluda: %s', async (_label, cust, lastSale, now) => {
    await connect();
    customer('cli_marta', cust);
    sale('s1', 'cli_marta', lastSale as string);
    const r = await sendComebackMessages(env(), conn(), 'T', now as Date);
    expect(r.sent).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no cuenta las ventas anuladas como visita', async () => {
    await connect();
    customer('cli_marta');
    sale('s1', 'cli_marta', '2026-12-01 15:00:00');
    sale('s2', 'cli_marta', '2026-12-10 15:00:00', { status: 'cancelada' });
    expect((await sendComebackMessages(env(), conn(), 'T', TUESDAY)).sent).toBe(1);
  });

  it(`no pasa de ${MAX_PER_DAY} saludos por tienda al día`, async () => {
    await connect();
    for (let i = 0; i < MAX_PER_DAY + 3; i++) {
      customer(`cli_${i}`, { phone: `300${String(1000000 + i)}` });
      sale(`s_${i}`, `cli_${i}`, '2026-12-01 15:00:00');
    }
    const r = await sendComebackMessages(env(), conn(), 'T', TUESDAY);
    expect(r.sent).toBe(MAX_PER_DAY);
  });

  it('si Meta falla, lo registra y sigue con los demás', async () => {
    await connect();
    customer('cli_a');
    customer('cli_b', { phone: '3009998877' });
    sale('s1', 'cli_a', '2026-12-01 15:00:00');
    sale('s2', 'cli_b', '2026-12-01 15:00:00');
    fetchMock
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'Número inválido' } }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: 'wamid.2' }] }), { status: 200 }));
    const r = await sendComebackMessages(env(), conn(), 'T', TUESDAY);
    expect(r).toEqual({ sent: 1, failed: 1 });
    expect(db.get<{ last_error: string }>('SELECT last_error FROM whatsapp_connections')?.last_error).toBe('Número inválido');
  });

  describe('runWhatsAppComeback', () => {
    beforeEach(() => {
      // store_name existe en producción pero no en el esquema base de pruebas.
      db.sqlite.exec('ALTER TABLE user_profiles ADD COLUMN store_name TEXT');
      db.sqlite.exec(`UPDATE user_profiles SET subscription_status = 'active', store_name = 'Tienda Don José'`);
    });

    it('recorre las tiendas con el saludo encendido y aprobado', async () => {
      await connect();
      customer('cli_marta');
      sale('s1', 'cli_marta', '2026-12-01 15:00:00');
      expect(await runWhatsAppComeback(env(), TUESDAY)).toEqual({ stores: 1, sent: 1, failed: 0 });
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body.template.components[0].parameters[1].text).toBe('Tienda Don José');
    });

    it.each([
      ['apagado', { comeback_enabled: 0 }, 'active'],
      ['plantilla en revisión', { comeback_template_status: 'PENDING' }, 'active'],
      ['suscripción vencida', {}, 'expired'],
    ])('no envía: %s', async (_label, extra, subscription) => {
      await connect(extra);
      db.sqlite.exec(`UPDATE user_profiles SET subscription_status = '${subscription}'`);
      customer('cli_marta');
      sale('s1', 'cli_marta', '2026-12-01 15:00:00');
      const r = await runWhatsAppComeback(env(), TUESDAY);
      expect(r.sent).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});

describe('ruta /api/whatsapp/comeback', () => {
  const app = (db: D1DatabaseFake, tenantId = TENANT_ID) => {
    const a = new Hono();
    a.use('*', async (c, next) => {
      c.set('tenant' as never, { id: tenantId } as never);
      c.set('clerkUserId' as never, `clerk_${tenantId}` as never);
      await next();
    });
    a.route('/api/whatsapp', whatsappRoutes);
    return a;
  };
  const patch = (db: D1DatabaseFake, body: unknown) =>
    app(db).request(
      '/api/whatsapp/comeback',
      { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      { DB: db, WHATSAPP_TOKEN_KEY: KEY }
    );

  let db: D1DatabaseFake;
  let fetchMock: jest.Mock;
  beforeEach(async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    db = new D1DatabaseFake();
    seed(db);
    db.insert('whatsapp_connections', {
      user_profile_id: TENANT_ID,
      waba_id: '111',
      phone_number_id: '222',
      access_token_enc: await encryptSecret('tok', KEY),
      template_status: 'APPROVED',
    });
    fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      // GET: la plantilla aún no existe; POST: Meta la recibe para revisión.
      if (!init?.method || init.method === 'GET') return new Response(JSON.stringify({ data: [] }), { status: 200 });
      return new Response(JSON.stringify({ id: 'tpl', status: 'PENDING' }), { status: 200 });
    });
    global.fetch = fetchMock as never;
  });

  it('viene apagado, con 15 días y la frase de siempre', async () => {
    const res = await app(db).request('/api/whatsapp/status', {}, { DB: db, WHATSAPP_TOKEN_KEY: KEY });
    const comeback = ((await res.json()) as { data: { connection: { comeback: Record<string, unknown> } } }).data.connection.comeback;
    expect(comeback).toMatchObject({ enabled: false, days: 15, note: null, template_status: null });
    expect(comeback.preview).toContain(DEFAULT_COMEBACK_NOTE);
  });

  it('al encenderlo crea la plantilla de publicidad en la cuenta del tendero', async () => {
    const res = await patch(db, { enabled: true });
    expect(res.status).toBe(200);
    const data = ((await res.json()) as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ enabled: true, template_status: 'PENDING' });

    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(post![0]).toContain('/111/message_templates');
    const body = JSON.parse(post![1].body);
    expect(body).toMatchObject({ name: 'te_extranamos', category: 'MARKETING', language: 'es' });
  });

  it('guarda días y frase, y rechaza valores fuera de rango', async () => {
    const ok = await patch(db, { days: 20, note: ' Llegó el pan. ' });
    expect(((await ok.json()) as { data: Record<string, unknown> }).data).toMatchObject({ days: 20, note: 'Llegó el pan.' });
    expect((await patch(db, { days: 3 })).status).toBe(400);
    expect((await patch(db, { note: 'x'.repeat(81) })).status).toBe(400);
    expect((await patch(db, {})).status).toBe(400);
  });

  it('sin WhatsApp conectado responde 404', async () => {
    db.sqlite.exec('DELETE FROM whatsapp_connections');
    expect((await patch(db, { enabled: true })).status).toBe(404);
  });

  it('el registro de saludos solo trae los de la propia tienda', async () => {
    db.insert('whatsapp_comeback_log', { id: 'l1', tenant_id: TENANT_ID, customer_id: 'c1', last_sale_on: '2026-12-01', sent_on: '2099-01-01', status: 'sent' });
    db.insert('whatsapp_comeback_log', { id: 'l2', tenant_id: OTHER_TENANT_ID, customer_id: 'c2', last_sale_on: '2026-12-01', sent_on: '2099-01-01', status: 'sent' });
    const res = await app(db).request('/api/whatsapp/comeback/recent', {}, { DB: db });
    const rows = ((await res.json()) as { data: Array<{ customer_id: string }> }).data;
    expect(rows.map((r) => r.customer_id)).toEqual(['c1']);
  });
});

describe('permiso de saludos del cliente', () => {
  it('guarda cuándo aceptó y, si lo quita, cuándo pidió la baja', async () => {
    const w = createWorker();
    seed(w.db);
    const created = await w.call('POST', '/api/customers', { name: 'Luz', phone: '3001112233', whatsapp_promo_opt_in: true });
    expect(created.status).toBe(201);
    expect(created.json.data.whatsapp_promo_opt_in).toBe(1);
    expect(created.json.data.whatsapp_promo_opt_in_at).toBeTruthy();
    expect(created.json.data.whatsapp_opt_in).toBe(0);

    const id = created.json.data.id;
    const off = await w.call('PUT', `/api/customers/${id}`, { whatsapp_promo_opt_in: false, whatsapp_promo_opt_out_at: null });
    expect(off.json.data.whatsapp_promo_opt_in).toBe(0);
    expect(off.json.data.whatsapp_promo_opt_out_at).toBeTruthy();

    const untouched = await w.call('PUT', `/api/customers/${id}`, { name: 'Luz Marina', whatsapp_promo_opt_in_at: '2020-01-01' });
    expect(untouched.json.data.whatsapp_promo_opt_in).toBe(0);
    expect(untouched.json.data.whatsapp_promo_opt_in_at).toBe(created.json.data.whatsapp_promo_opt_in_at);
  });
});
