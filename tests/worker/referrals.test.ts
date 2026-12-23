/**
 * Programa de referidos (/api/referrals + apply-payment): el tendero que trae
 * otra tienda gana un mes gratis cuando esa tienda paga su primer plan.
 * Contra el esquema real de D1 (migración 046).
 */
import { Hono } from 'hono';
import referralRoutes, {
  generateReferralCode,
  normalizeReferralCode,
  referralDisplayName,
} from '../../cloudflare-migration/src/routes/referrals';
import userProfileRoutes from '../../cloudflare-migration/src/routes/user-profiles';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const asOwner = async (tenantId: string, path: string, method = 'GET', body?: unknown) => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: tenantId } as never);
    c.set('clerkUserId' as never, `clerk_${tenantId}` as never);
    await next();
  });
  app.route('/api/referrals', referralRoutes);
  const res = await app.request(
    `/api/referrals${path}`,
    { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined },
    { DB: db }
  );
  return { status: res.status, json: (await res.json()) as Json };
};

const applyPayment = async (profileId: string, body: Record<string, unknown>) => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    c.set('tenant' as never, { id: profileId, is_superadmin: true } as never);
    await next();
  });
  app.route('/api/user-profiles', userProfileRoutes);
  const res = await app.request(`/api/user-profiles/${profileId}/apply-payment`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { DB: db });
  return { status: res.status, json: (await res.json()) as Json };
};

const profile = (id: string): Json => db.get(`SELECT * FROM user_profiles WHERE id = ?`, id);
const daysFromNow = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();

const addProfile = (id: string, extra: Record<string, unknown> = {}) =>
  db.insert('user_profiles', {
    id, clerk_user_id: `clerk_${id}`, email: `${id}@tienda.co`, role: 'admin',
    subscription_status: 'trial', trial_end_date: inDays(20),
    full_name: `${id[0].toUpperCase()}${id.slice(1)} Pérez`, ...extra,
  });

const codeOf = async (id: string) => (await asOwner(id, '/me')).json.data.code as string;

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  db = new D1DatabaseFake();
  for (const col of [
    'has_ai_addon INTEGER DEFAULT 0', 'has_store_addon INTEGER DEFAULT 0', 'has_email_addon INTEGER DEFAULT 0',
    'store_addon_expires_at TEXT', 'ai_addon_expires_at TEXT', 'email_addon_expires_at TEXT',
    'business_type TEXT', 'has_fe_addon INTEGER DEFAULT 0',
  ]) {
    try {
      db.sqlite.exec(`ALTER TABLE user_profiles ADD COLUMN ${col}`);
    } catch {
      // ya existe en el esquema base
    }
  }
  // Quien recomienda: ya paga, le quedan 10 días.
  addProfile('ana', { subscription_status: 'active', next_billing_date: inDays(10), last_payment_date: inDays(-20), trial_end_date: null });
  // Tienda nueva en prueba.
  addProfile('beto');
});

describe('códigos', () => {
  it('genera 6 caracteres sin letras que se confunden', () => {
    for (let i = 0; i < 50; i++) expect(generateReferralCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });

  it('acepta el código escrito con minúsculas, espacios o guion', () => {
    expect(normalizeReferralCode(' k7x-q2m ')).toBe('K7XQ2M');
    expect(normalizeReferralCode('K7XQ2')).toBe('');
    expect(normalizeReferralCode('K7XQ2O')).toBe(''); // la O no existe en los códigos
    expect(normalizeReferralCode(42)).toBe('');
  });

  it('muestra el nombre de la tienda o el primer nombre del dueño, nunca el correo', () => {
    expect(referralDisplayName({ store_name: 'Tienda La 14', full_name: 'Ana Pérez' })).toBe('Tienda La 14');
    expect(referralDisplayName({ store_name: null, full_name: 'Ana Pérez' })).toBe('Ana');
    expect(referralDisplayName(null)).toBe('Una tienda');
  });
});

describe('GET /me', () => {
  it('crea el código una sola vez y lo guarda', async () => {
    const first = await asOwner('ana', '/me');
    expect(first.status).toBe(200);
    expect(first.json.data.code).toMatch(/^[A-Z2-9]{6}$/);
    expect((await asOwner('ana', '/me')).json.data.code).toBe(first.json.data.code);
    expect(profile('ana').referral_code).toBe(first.json.data.code);
  });

  it('un empleado (otro usuario de Clerk) no lo ve', async () => {
    const app = new Hono();
    app.use('*', async (c, next) => {
      c.set('tenant' as never, { id: 'ana' } as never);
      c.set('clerkUserId' as never, 'clerk_cajero' as never);
      await next();
    });
    app.route('/api/referrals', referralRoutes);
    const res = await app.request('/api/referrals/me', {}, { DB: db });
    expect(res.status).toBe(403);
  });
});

describe('POST /claim', () => {
  it('la tienda nueva registra quién la recomendó y la otra la ve en su lista', async () => {
    const code = await codeOf('ana');
    const res = await asOwner('beto', '/claim', 'POST', { code: code.toLowerCase() });
    expect(res.status).toBe(200);
    expect(res.json.data.referred_by).toEqual({ name: 'Ana' });
    expect(res.json.data.can_claim).toBe(false);

    const ana = (await asOwner('ana', '/me')).json.data;
    expect(ana.referrals).toHaveLength(1);
    expect(ana.referrals[0]).toMatchObject({ name: 'Beto', rewarded: false });
    expect(ana.free_months_earned).toBe(0);
  });

  it('no deja usar el propio código, uno que no existe ni cambiar de recomendador', async () => {
    addProfile('caro');
    const anaCode = await codeOf('ana');
    const caroCode = await codeOf('caro');
    expect((await asOwner('ana', '/claim', 'POST', { code: anaCode })).status).toBe(400);
    expect((await asOwner('beto', '/claim', 'POST', { code: 'ZZZZZZ' })).status).toBe(404);
    expect((await asOwner('beto', '/claim', 'POST', { code: 'hola' })).status).toBe(400);
    expect((await asOwner('beto', '/claim', 'POST', { code: anaCode })).status).toBe(200);
    expect((await asOwner('beto', '/claim', 'POST', { code: caroCode })).status).toBe(409);
  });

  it('una tienda que ya pagó no puede decir que la recomendaron', async () => {
    addProfile('caro');
    const caroCode = await codeOf('caro');
    const res = await asOwner('ana', '/claim', 'POST', { code: caroCode });
    expect(res.status).toBe(409);
    expect((await asOwner('ana', '/me')).json.data.can_claim).toBe(false);
  });

  it('dos tiendas no se pueden recomendar entre sí', async () => {
    addProfile('caro');
    const betoCode = await codeOf('beto');
    const caroCode = await codeOf('caro');
    expect((await asOwner('caro', '/claim', 'POST', { code: betoCode })).status).toBe(200);
    expect((await asOwner('beto', '/claim', 'POST', { code: caroCode })).status).toBe(409);
  });
});

describe('mes gratis al pagar', () => {
  const firstPayment = (key = 'epayco-1') =>
    applyPayment('beto', { kind: 'plan', plan_id: 'plan-abarrotes-monthly', payment_key: key, amount: 24900 });

  it('cuando la tienda recomendada paga su primer mes, quien la trajo gana un mes', async () => {
    await asOwner('beto', '/claim', 'POST', { code: await codeOf('ana') });
    const before = daysFromNow(profile('ana').next_billing_date);
    const res = await firstPayment();
    expect(res.status).toBe(200);
    expect(res.json.data.applied).toBe(true);

    const after = daysFromNow(profile('ana').next_billing_date);
    expect(after - before).toBeGreaterThanOrEqual(28);
    expect(after - before).toBeLessThanOrEqual(31);
    expect(profile('ana').subscription_status).toBe('active');

    const ana = (await asOwner('ana', '/me')).json.data;
    expect(ana.free_months_earned).toBe(1);
    expect(ana.referrals[0].rewarded).toBe(true);
  });

  it('el mismo pago repetido (webhook + página de retorno) no regala dos meses', async () => {
    await asOwner('beto', '/claim', 'POST', { code: await codeOf('ana') });
    await firstPayment('epayco-1');
    const once = profile('ana').next_billing_date;
    expect((await firstPayment('epayco-1')).json.data.applied).toBe(false);
    expect(profile('ana').next_billing_date).toBe(once);
  });

  it('solo el primer pago cuenta: renovar el mes siguiente no da otro mes', async () => {
    await asOwner('beto', '/claim', 'POST', { code: await codeOf('ana') });
    await firstPayment('epayco-1');
    const once = profile('ana').next_billing_date;
    await firstPayment('epayco-2');
    expect(profile('ana').next_billing_date).toBe(once);
  });

  it('comprar un complemento (tienda online) no cuenta como pago del plan', async () => {
    await asOwner('beto', '/claim', 'POST', { code: await codeOf('ana') });
    const before = profile('ana').next_billing_date;
    await applyPayment('beto', { kind: 'store', payment_key: 'epayco-addon', amount: 10000 });
    expect(profile('ana').next_billing_date).toBe(before);
    expect((await asOwner('ana', '/me')).json.data.free_months_earned).toBe(0);
  });

  it('el plan anual también cuenta', async () => {
    await asOwner('beto', '/claim', 'POST', { code: await codeOf('ana') });
    await applyPayment('beto', { kind: 'plan_fe_annual', payment_key: 'epayco-anual', amount: 469900 });
    expect((await asOwner('ana', '/me')).json.data.free_months_earned).toBe(1);
  });

  it('si quien recomendó está en prueba, se le alarga la prueba un mes', async () => {
    addProfile('caro');
    await asOwner('caro', '/claim', 'POST', { code: await codeOf('beto') });
    const before = daysFromNow(profile('beto').trial_end_date);
    await applyPayment('caro', { kind: 'plan', plan_id: 'plan-abarrotes-monthly', payment_key: 'epayco-c', amount: 24900 });
    expect(profile('beto').subscription_status).toBe('trial');
    expect(daysFromNow(profile('beto').trial_end_date) - before).toBeGreaterThanOrEqual(28);
  });

  it('si quien recomendó ya estaba vencido, vuelve a estar activo un mes', async () => {
    db.sqlite.exec(`UPDATE user_profiles SET subscription_status = 'expired', next_billing_date = '${inDays(-15)}' WHERE id = 'ana'`);
    await asOwner('beto', '/claim', 'POST', { code: await codeOf('ana') });
    await firstPayment();
    expect(profile('ana').subscription_status).toBe('active');
    const left = daysFromNow(profile('ana').next_billing_date);
    expect(left).toBeGreaterThanOrEqual(28);
    expect(left).toBeLessThanOrEqual(31);
  });

  it('pagar sin haber llegado recomendado no le suma nada a nadie', async () => {
    const before = profile('ana').next_billing_date;
    await firstPayment();
    expect(profile('ana').next_billing_date).toBe(before);
  });
});
