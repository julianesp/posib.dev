/**
 * POST /api/user-profiles/:id/apply-payment con el plan anual de facturación
 * electrónica: un solo pago activa el plan por 12 meses, pero la facturación
 * electrónica queda pendiente hasta que el superadmin verifica los documentos.
 * Pasar luego al plan mensual apaga la facturación electrónica del plan anual.
 */
import { Hono } from 'hono';
import userProfileRoutes from '../../cloudflare-migration/src/routes/user-profiles';
import { D1DatabaseFake } from './helpers/d1-sqlite';

let db: D1DatabaseFake;

const applyPayment = async (body: Record<string, unknown>) => {
  const app = new Hono();
  app.use('*', async (c, next) => {
    // apply-payment solo lo llama el webhook (X-Webhook-Secret → superadmin).
    c.set('tenant' as never, { id: 'p1', is_superadmin: true } as never);
    await next();
  });
  app.route('/api/user-profiles', userProfileRoutes);
  const res = await app.request('/api/user-profiles/p1/apply-payment', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { DB: db });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const profile = () => db.sqlite.prepare(`SELECT * FROM user_profiles WHERE id = 'p1'`).get() as any;
const daysFromNow = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  db = new D1DatabaseFake();
  for (const col of [
    'has_ai_addon INTEGER DEFAULT 0', 'has_store_addon INTEGER DEFAULT 0', 'has_email_addon INTEGER DEFAULT 0',
    'store_addon_expires_at TEXT', 'ai_addon_expires_at TEXT', 'email_addon_expires_at TEXT',
    // En producción existe, pero ninguna migración del repo la crea.
    'business_type TEXT',
  ]) {
    try {
      db.sqlite.exec(`ALTER TABLE user_profiles ADD COLUMN ${col}`);
    } catch {
      // ya existe en el esquema base
    }
  }
  db.insert('user_profiles', {
    id: 'p1', clerk_user_id: 'clerk_p1', email: 'a@b.co', role: 'admin',
    subscription_status: 'trial', trial_end_date: '2026-01-01T00:00:00.000Z',
  });
});

describe('plan anual con facturación electrónica', () => {
  it('un pago activa 12 meses y deja la facturación electrónica pendiente de verificación', async () => {
    const res = await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-1', amount: 469900 });
    expect(res.status).toBe(200);
    expect(res.json.data.applied).toBe(true);
    const p = profile();
    expect(p.subscription_status).toBe('active');
    expect(p.plan_id).toBe('plan-fe-annual');
    expect(p.has_fe_addon).toBe(0);
    expect(res.json.data.profile?.has_fe_addon ?? 0).toBe(0);
    expect(p.trial_end_date).toBeNull();
    expect(daysFromNow(p.next_billing_date)).toBeGreaterThanOrEqual(364);
    expect(daysFromNow(p.next_billing_date)).toBeLessThanOrEqual(366);
  });

  it('el mismo pago dos veces no suma otro año', async () => {
    await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-1', amount: 469900 });
    const first = profile().next_billing_date;
    const again = await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-1', amount: 469900 });
    expect(again.json.data.applied).toBe(false);
    expect(profile().next_billing_date).toBe(first);
  });

  it('renovar antes de vencer suma el año al final del período vigente', async () => {
    const in20 = new Date(Date.now() + 20 * 86_400_000).toISOString();
    db.sqlite.exec(`UPDATE user_profiles SET subscription_status = 'active', next_billing_date = '${in20}' WHERE id = 'p1'`);
    await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-2', amount: 469900 });
    expect(daysFromNow(profile().next_billing_date)).toBeGreaterThanOrEqual(384);
  });

  it('renovar el año no apaga la facturación electrónica ya verificada', async () => {
    await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-1', amount: 469900 });
    // El superadmin verificó los documentos y la activó.
    db.sqlite.exec(`UPDATE user_profiles SET has_fe_addon = 1 WHERE id = 'p1'`);
    await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-5', amount: 469900 });
    expect(profile().has_fe_addon).toBe(1);
  });

  it('pasar al plan mensual apaga la facturación electrónica del plan anual', async () => {
    await applyPayment({ kind: 'plan_fe_annual', payment_key: 'epayco-ref-1', amount: 469900 });
    db.sqlite.exec(`UPDATE user_profiles SET has_fe_addon = 1 WHERE id = 'p1'`);
    const monthly = await applyPayment({ kind: 'plan', plan_id: 'plan-abarrotes-monthly', business_type: 'abarrotes', payment_key: 'epayco-ref-3', amount: 24900 });
    expect(monthly.status).toBe(200);
    expect(profile().plan_id).toBe('plan-abarrotes-monthly');
    expect(profile().has_fe_addon).toBe(0);
  });

  it('el plan mensual respeta la facturación electrónica activada a mano', async () => {
    db.sqlite.exec(`UPDATE user_profiles SET has_fe_addon = 1, plan_id = 'plan-abarrotes-monthly' WHERE id = 'p1'`);
    const monthly = await applyPayment({ kind: 'plan', plan_id: 'plan-abarrotes-monthly', business_type: 'abarrotes', payment_key: 'epayco-ref-4', amount: 24900 });
    expect(monthly.json.data.applied).toBe(true);
    expect(profile().has_fe_addon).toBe(1);
  });
});
