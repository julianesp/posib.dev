/**
 * Recordatorios de fiado por WhatsApp desde el número del tendero.
 */
import { webcrypto } from 'node:crypto';
import { Hono } from 'hono';
import {
  buildReminderParams,
  decryptSecret,
  dueDatePhrase,
  encryptSecret,
  normalizeWhatsAppPhone,
  shouldSendWhatsAppReminder,
} from '../../cloudflare-migration/src/utils/whatsapp';
import { sendWhatsAppReminders } from '../../cloudflare-migration/src/routes/email';
import whatsappRoutes from '../../cloudflare-migration/src/routes/whatsapp';
import { createWorker, seed, TENANT_ID } from './helpers/worker-app';
import { D1DatabaseFake } from './helpers/d1-sqlite';

if (!globalThis.crypto?.subtle) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as any).crypto = webcrypto;
}

const KEY = Buffer.alloc(32, 7).toString('base64');
// Martes 2 de diciembre de 2026, 8 a.m. en Colombia (13:00 UTC).
const TUESDAY = new Date('2026-12-02T13:00:00Z');
const SUNDAY = new Date('2026-12-06T13:00:00Z');
const MONDAY = new Date('2026-12-07T13:00:00Z');

describe('lógica pura', () => {
  it.each([
    ['3174503604', '573174503604'],
    ['+57 317 450 3604', '573174503604'],
    ['573174503604', '573174503604'],
    ['0057 3174503604', '573174503604'],
    ['6012345678', null], // fijo de Bogotá: no tiene WhatsApp
    ['12345', null],
    ['', null],
    [null, null],
  ])('normalizeWhatsAppPhone(%j) → %j', (input, expected) => {
    expect(normalizeWhatsAppPhone(input as string | null)).toBe(expected);
  });

  it('arma la frase del vencimiento en fecha de Colombia', () => {
    expect(dueDatePhrase(0, TUESDAY)).toBe('que vence hoy');
    expect(dueDatePhrase(3, TUESDAY)).toBe('que vence el 5 de diciembre');
    expect(dueDatePhrase(-7, TUESDAY)).toBe('que venció el 25 de noviembre');
  });

  it('manda los mismos días que el correo, nunca en domingo, y el lunes repone el domingo', () => {
    expect(shouldSendWhatsAppReminder(3, TUESDAY)).toBe(true);
    expect(shouldSendWhatsAppReminder(0, TUESDAY)).toBe(true);
    expect(shouldSendWhatsAppReminder(-7, TUESDAY)).toBe(true);
    expect(shouldSendWhatsAppReminder(1, TUESDAY)).toBe(false);
    expect(shouldSendWhatsAppReminder(-3, TUESDAY)).toBe(false);

    expect(shouldSendWhatsAppReminder(0, SUNDAY)).toBe(false);
    // Lunes: vencía ayer domingo (-1) o faltaban 3 días ayer (2 hoy).
    expect(shouldSendWhatsAppReminder(-1, MONDAY)).toBe(true);
    expect(shouldSendWhatsAppReminder(2, MONDAY)).toBe(true);
    expect(shouldSendWhatsAppReminder(-2, MONDAY)).toBe(false);
  });

  it('usa el primer nombre y quita saltos de línea (WhatsApp los rechaza)', () => {
    expect(
      buildReminderParams({ customerName: 'Rosa  María\nPérez', storeName: 'Tienda\nDon José', debt: 45000.4, days: 0, now: TUESDAY })
    ).toEqual(['Rosa', 'Tienda Don José', '$45.000', 'que vence hoy']);
  });

  it('cifra y descifra el token', async () => {
    const enc = await encryptSecret('EAAG-token', KEY);
    expect(enc).not.toContain('EAAG');
    expect(await decryptSecret(enc, KEY)).toBe('EAAG-token');
    await expect(encryptSecret('x', undefined)).rejects.toThrow('WHATSAPP_TOKEN_KEY');
  });
});

describe('envío desde el cron', () => {
  let db: D1DatabaseFake;
  let fetchMock: jest.Mock;

  const debtor = (extra: Partial<{ id: string; phone: string; days: number; whatsappOptIn: boolean; debt: number }> = {}) => ({
    id: 'cli_rosa',
    name: 'Doña Rosa',
    phone: '3001234567',
    debt: 30000,
    days: 0,
    whatsappOptIn: true,
    ...extra,
  });

  const connect = async (extra: Record<string, unknown> = {}) =>
    db.insert('whatsapp_connections', {
      user_profile_id: TENANT_ID,
      waba_id: '111',
      phone_number_id: '222',
      access_token_enc: await encryptSecret('tok', KEY),
      template_status: 'APPROVED',
      enabled: 1,
      ...extra,
    });

  const env = () => ({ DB: db, WHATSAPP_TOKEN_KEY: KEY }) as never;

  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    db = new D1DatabaseFake();
    seed(db);
    fetchMock = jest.fn(async () =>
      new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 })
    );
    global.fetch = fetchMock as never;
  });

  it('envía la plantilla desde el número del tendero al cliente que aceptó', async () => {
    await connect();
    const r = await sendWhatsAppReminders(env(), TENANT_ID, 'Tienda Don José', [debtor()], TUESDAY);
    expect(r).toEqual({ sent: 1, failed: 0 });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain('/222/messages');
    expect(init.headers.Authorization).toBe('Bearer tok');
    const body = JSON.parse(init.body);
    expect(body.to).toBe('573001234567');
    expect(body.template.name).toBe('recordatorio_fiado');
    expect(body.template.components[0].parameters.map((p: { text: string }) => p.text)).toEqual([
      'Doña',
      'Tienda Don José',
      '$30.000',
      'que vence hoy',
    ]);
    expect(db.get('SELECT status, wa_message_id FROM whatsapp_reminder_log')).toEqual({
      status: 'sent',
      wa_message_id: 'wamid.1',
    });
  });

  it('no repite el mismo día aunque el cron corra otra vez', async () => {
    await connect();
    await sendWhatsAppReminders(env(), TENANT_ID, 'T', [debtor()], TUESDAY);
    const again = await sendWhatsAppReminders(env(), TENANT_ID, 'T', [debtor()], TUESDAY);
    expect(again).toEqual({ sent: 0, failed: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['sin permiso del cliente', {}, { whatsappOptIn: false }, TUESDAY],
    ['en domingo', {}, {}, SUNDAY],
    ['día que no toca', {}, { days: 1 }, TUESDAY],
    ['teléfono fijo', {}, { phone: '6012345678' }, TUESDAY],
    ['tendero lo apagó', { enabled: 0 }, {}, TUESDAY],
    ['plantilla en revisión', { template_status: 'PENDING' }, {}, TUESDAY],
  ])('no envía: %s', async (_label, conn, d, now) => {
    await connect(conn);
    const r = await sendWhatsAppReminders(env(), TENANT_ID, 'T', [debtor(d)], now as Date);
    expect(r.sent).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no envía si la tienda no ha conectado WhatsApp', async () => {
    const r = await sendWhatsAppReminders(env(), TENANT_ID, 'T', [debtor()], TUESDAY);
    expect(r).toEqual({ sent: 0, failed: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('si Meta falla, lo registra y sigue con los demás clientes', async () => {
    await connect();
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: 'Número inválido', code: 131026 } }), { status: 400 })
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ messages: [{ id: 'wamid.2' }] }), { status: 200 }));

    const r = await sendWhatsAppReminders(
      env(),
      TENANT_ID,
      'T',
      [debtor(), debtor({ id: 'cli_pedro', phone: '3009998877' })],
      TUESDAY
    );
    expect(r).toEqual({ sent: 1, failed: 1 });
    expect(db.get<{ last_error: string }>('SELECT last_error FROM whatsapp_connections')?.last_error).toBe(
      'Número inválido'
    );
  });
});

describe('ruta /api/whatsapp', () => {
  const app = (clerkUserId: string, db: D1DatabaseFake) => {
    const a = new Hono();
    a.use('*', async (c, next) => {
      c.set('tenant' as never, { id: TENANT_ID } as never);
      c.set('clerkUserId' as never, clerkUserId as never);
      await next();
    });
    a.route('/api/whatsapp', whatsappRoutes);
    return a;
  };

  it('solo el dueño puede ver o cambiar la conexión', async () => {
    const db = new D1DatabaseFake();
    seed(db);
    const env = { DB: db };
    expect((await app('clerk_empleada', db).request('/api/whatsapp/status', {}, env)).status).toBe(403);
    const res = await app(`clerk_${TENANT_ID}`, db).request('/api/whatsapp/status', {}, env);
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { available: boolean } }).data.available).toBe(false);
  });

  it('nunca devuelve el token en el estado', async () => {
    const db = new D1DatabaseFake();
    seed(db);
    db.insert('whatsapp_connections', {
      user_profile_id: TENANT_ID,
      waba_id: '111',
      phone_number_id: '222',
      access_token_enc: await encryptSecret('secreto', KEY),
      template_status: 'APPROVED',
    });
    const res = await app(`clerk_${TENANT_ID}`, db).request('/api/whatsapp/status', {}, { DB: db, WHATSAPP_TOKEN_KEY: KEY });
    const text = await res.text();
    expect(text).not.toContain('access_token');
    expect(text).not.toContain('v1:');
    expect(JSON.parse(text).data.connection.template_status).toBe('APPROVED');
  });
});

describe('permiso de WhatsApp del cliente', () => {
  it('guarda el permiso con fecha del servidor al crear y al editar', async () => {
    const w = createWorker();
    seed(w.db);
    const created = await w.call('POST', '/api/customers', {
      name: 'Luz',
      email: 'luz@correo.com',
      phone: '3001112233',
      whatsapp_opt_in: true,
    });
    expect(created.status).toBe(201);
    expect(created.json.data.whatsapp_opt_in).toBe(1);
    expect(created.json.data.whatsapp_opt_in_at).toBeTruthy();

    const id = created.json.data.id;
    const off = await w.call('PUT', `/api/customers/${id}`, { whatsapp_opt_in: false, whatsapp_opt_in_at: '2020-01-01' });
    expect(off.json.data.whatsapp_opt_in).toBe(0);
    expect(off.json.data.whatsapp_opt_in_at).toBeNull();

    const untouched = await w.call('PUT', `/api/customers/${id}`, { name: 'Luz Marina' });
    expect(untouched.json.data.whatsapp_opt_in).toBe(0);
  });
});
