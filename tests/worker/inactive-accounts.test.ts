/**
 * Limpieza de cuentas inactivas: a quién se avisa, cuándo se borra, qué se
 * borra y el enlace del correo (eliminar ya / conservar).
 */
import { Hono } from 'hono';
import accountNoticeRoutes from '../../cloudflare-migration/src/routes/account-notice';
import { runInactiveAccountCleanup } from '../../cloudflare-migration/src/utils/inactive-accounts';
import { D1DatabaseFake } from './helpers/d1-sqlite';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-23T15:00:00Z');
const iso = (ms: number) => new Date(ms).toISOString();

type ClerkUser = { last_active_at?: number; last_sign_in_at?: number; created_at?: number } | 'missing' | 'error';

function setup() {
  const db = new D1DatabaseFake();
  const clerk: Record<string, ClerkUser> = {};
  const emails: Array<{ to: string[]; subject: string; html: string }> = [];
  const telegram: string[] = [];
  const clerkDeleted: string[] = [];
  let resendFails = false;

  const fetchMock = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.startsWith('https://api.clerk.com/v1/users/')) {
      const id = decodeURIComponent(url.split('/').pop()!);
      if (init?.method === 'DELETE') {
        clerkDeleted.push(id);
        return new Response('{}', { status: 200 });
      }
      const user = clerk[id] ?? 'missing';
      if (user === 'missing') return new Response('{}', { status: 404 });
      if (user === 'error') return new Response('{}', { status: 500 });
      return new Response(JSON.stringify(user), { status: 200 });
    }
    if (url === 'https://api.resend.com/emails') {
      if (resendFails) return new Response('cuota', { status: 429 });
      emails.push(JSON.parse(String(init!.body)));
      return new Response('{}', { status: 200 });
    }
    if (url.includes('api.telegram.org')) {
      telegram.push(JSON.parse(String(init!.body)).text);
      return new Response('{"ok":true}', { status: 200 });
    }
    throw new Error(`fetch inesperado: ${url}`);
  });
  global.fetch = fetchMock as unknown as typeof fetch;

  const kvDeleted: string[] = [];
  const env = {
    DB: db,
    TENANTS: { delete: async (k: string) => void kvDeleted.push(k) },
    CLERK_SECRET_KEY: 'sk_test',
    RESEND_API_KEY: 're_test',
    TELEGRAM_BOT_TOKEN: 'tg',
    APP_URL: 'https://posib.dev',
    INACTIVE_CLEANUP: '1',
  } as never;

  const profile = (id: string, extra: Record<string, unknown> = {}) => {
    db.insert('user_profiles', {
      id,
      clerk_user_id: `clerk_${id}`,
      email: `${id}@correo.com`,
      role: 'admin',
      full_name: `Dueña ${id}`,
      subscription_status: 'trial',
      created_at: iso(NOW - 60 * DAY),
      ...extra,
    });
  };
  // Superadmin con Telegram para recibir los avisos.
  profile('admin', { is_superadmin: 1, subscription_status: 'active', telegram_chat_id: '999' });
  clerk.clerk_admin = { last_active_at: NOW };

  const app = new Hono();
  app.route('/api/account-notice', accountNoticeRoutes);
  const call = async (method: string, url: string) => {
    const res = await app.request(url, { method }, env);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: res.status, json: (await res.json()) as any };
  };

  return {
    db, env, clerk, emails, telegram, clerkDeleted, kvDeleted, profile, call,
    failResend: () => { resendFails = true; },
    tokenOf: (email: string) => emails.find((e) => e.to[0].includes(email))!.html.match(/\?t=([0-9a-f]{64})/)![1],
  };
}

describe('aviso de cuenta inactiva', () => {
  it('avisa solo a cuentas de prueba/vencidas con 30 días sin entrar ni vender', async () => {
    const t = setup();
    t.profile('vieja_prueba'); // ✔
    t.clerk.clerk_vieja_prueba = { last_sign_in_at: NOW - 40 * DAY };
    t.profile('vencida', { subscription_status: 'expired' }); // ✔ (no existe en Clerk)
    t.profile('pagando', { subscription_status: 'active' }); // ✘ paga
    t.clerk.clerk_pagando = { last_sign_in_at: NOW - 90 * DAY };
    t.profile('nueva', { created_at: iso(NOW - 10 * DAY) }); // ✘ recién creada
    t.profile('entra', {}); // ✘ entró hace poco
    t.clerk.clerk_entra = { last_active_at: NOW - 5 * DAY };
    t.profile('vende', {}); // ✘ vendió hace poco (aunque no entre)
    t.clerk.clerk_vende = { last_sign_in_at: NOW - 50 * DAY };
    t.db.insert('sales', {
      id: 's1', tenant_id: 'vende', sale_number: 'V-1', subtotal: 1000, total: 1000, cashier_id: 'vende',
      payment_method: 'efectivo', status: 'completada', created_at: iso(NOW - 2 * DAY),
    });
    t.profile('clerk_caido'); // ✘ Clerk falló: no se avisa
    t.clerk.clerk_clerk_caido = 'error';

    const result = await runInactiveAccountCleanup(t.env, NOW);

    expect(result.notified.sort()).toEqual(['vencida@correo.com', 'vieja_prueba@correo.com']);
    expect(t.emails).toHaveLength(2);
    expect(t.emails[0].subject).toContain('3 días');
    expect(t.emails[0].html).toContain('https://posib.dev/cuenta/eliminar?t=');
    expect(t.emails[0].html).toContain('sábado, 26 de diciembre');
    const notice = t.db.get<{ status: string; delete_after: string }>(
      "SELECT * FROM inactive_account_notices WHERE user_profile_id = 'vieja_prueba'"
    )!;
    expect(notice.status).toBe('pending');
    expect(notice.delete_after).toBe(iso(NOW + 3 * DAY));
    expect(t.telegram.join('\n')).toContain('vieja_prueba@correo.com');
    expect(result.skipped.map((s) => s.email)).toEqual(['clerk_caido@correo.com']);

    // Al día siguiente no se repite el correo.
    await runInactiveAccountCleanup(t.env, NOW + DAY);
    expect(t.emails).toHaveLength(2);
  });

  it('si el correo no sale no queda aviso (y por tanto nunca se borra)', async () => {
    const t = setup();
    t.profile('sin_correo');
    t.failResend();
    const result = await runInactiveAccountCleanup(t.env, NOW);
    expect(result.notified).toEqual([]);
    expect(t.db.get('SELECT * FROM inactive_account_notices')).toBeUndefined();
    await runInactiveAccountCleanup(t.env, NOW + 4 * DAY);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'sin_correo'")).toBeDefined();
  });

  it('apagado (INACTIVE_CLEANUP != "1") no hace nada', async () => {
    const t = setup();
    t.profile('vieja');
    const result = await runInactiveAccountCleanup({ ...(t.env as object), INACTIVE_CLEANUP: '0' } as never, NOW);
    expect(result.notified).toEqual([]);
    expect(t.emails).toHaveLength(0);
  });
});

describe('borrado a los 3 días', () => {
  function withStore() {
    const t = setup();
    t.profile('tienda');
    t.clerk.clerk_tienda = { last_sign_in_at: NOW - 45 * DAY };
    t.profile('vecina', { subscription_status: 'active' });
    for (const [id, tenant] of [['p1', 'tienda'], ['p2', 'tienda'], ['p3', 'vecina']]) {
      t.db.insert('products', { id, tenant_id: tenant, name: id, cost_price: 1, sale_price: 2, stock: 1 });
    }
    t.db.insert('customers', { id: 'c1', tenant_id: 'tienda', name: 'Rosa' });
    t.db.insert('sales', {
      id: 's_vieja', tenant_id: 'tienda', sale_number: 'V-1', subtotal: 2, total: 2, cashier_id: 'tienda',
      payment_method: 'efectivo', status: 'completada', created_at: iso(NOW - 70 * DAY),
    });
    t.db.insert('sale_items', {
      id: 'si1', tenant_id: 'tienda', sale_id: 's_vieja', product_id: 'p1', quantity: 1, unit_price: 2, subtotal: 2,
    });
    t.db.insert('payment_transactions', {
      id: 'pay1', user_profile_id: 'tienda', wompi_transaction_id: 'ep_1', amount: 24900, status: 'APPROVED',
      reference: 'REF-1', created_at: iso(NOW - 200 * DAY),
    });
    return t;
  }

  it('sin actividad desde el aviso: borra todos sus datos, el perfil y el usuario de Clerk', async () => {
    const t = withStore();
    await runInactiveAccountCleanup(t.env, NOW);
    // Dos días después todavía no.
    await runInactiveAccountCleanup(t.env, NOW + 2 * DAY);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'tienda'")).toBeDefined();

    const result = await runInactiveAccountCleanup(t.env, NOW + 3 * DAY);

    expect(result.deleted).toEqual(['tienda@correo.com']);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'tienda'")).toBeUndefined();
    for (const table of ['products', 'customers', 'sales', 'sale_items', 'payment_transactions']) {
      const col = table === 'payment_transactions' ? 'user_profile_id' : 'tenant_id';
      expect(t.db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = 'tienda'`)).toEqual({ n: 0 });
    }
    // La otra tienda queda intacta.
    expect(t.db.get("SELECT COUNT(*) AS n FROM products WHERE tenant_id = 'vecina'")).toEqual({ n: 1 });
    expect(t.clerkDeleted).toEqual(['clerk_tienda']);
    expect(t.kvDeleted).toEqual(['clerk:clerk_tienda']);

    const notice = t.db.get<{ status: string; deleted_summary: string }>(
      "SELECT * FROM inactive_account_notices WHERE user_profile_id = 'tienda'"
    )!;
    expect(notice.status).toBe('deleted');
    const summary = JSON.parse(notice.deleted_summary);
    expect(summary.rowsDeleted).toMatchObject({ products: 2, sales: 1, customers: 1 });
    expect(summary.payments).toEqual([expect.objectContaining({ id: 'pay1', amount: 24900, reference: 'REF-1' })]);
    expect(t.telegram.at(-1)).toContain('Cuentas inactivas eliminadas');
    expect(t.telegram.at(-1)).toContain('2 productos, 1 ventas, 1 clientes');
  });

  it('si entró después del aviso, la conserva', async () => {
    const t = withStore();
    await runInactiveAccountCleanup(t.env, NOW);
    t.clerk.clerk_tienda = { last_sign_in_at: NOW + DAY };
    const result = await runInactiveAccountCleanup(t.env, NOW + 3 * DAY);
    expect(result.kept).toEqual(['tienda@correo.com']);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'tienda'")).toBeDefined();
    expect(t.clerkDeleted).toEqual([]);
  });

  it('si en esos días empezó a pagar, la conserva', async () => {
    const t = withStore();
    await runInactiveAccountCleanup(t.env, NOW);
    t.db.exec("UPDATE user_profiles SET subscription_status = 'active' WHERE id = 'tienda'");
    const result = await runInactiveAccountCleanup(t.env, NOW + 3 * DAY);
    expect(result.kept).toEqual(['tienda@correo.com']);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'tienda'")).toBeDefined();
  });

  it('enlace del correo: ver, eliminar ya y no se puede reutilizar', async () => {
    const t = withStore();
    await runInactiveAccountCleanup(t.env, NOW);
    const token = t.tokenOf('tienda@');

    const info = await t.call('GET', `/api/account-notice/${token}`);
    expect(info.json.data).toMatchObject({ email: 'ti***@correo.com', status: 'pending' });
    expect((await t.call('GET', `/api/account-notice/${'0'.repeat(64)}`)).status).toBe(404);

    const del = await t.call('POST', `/api/account-notice/${token}/delete`);
    expect(del.status).toBe(200);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'tienda'")).toBeUndefined();
    expect(t.clerkDeleted).toEqual(['clerk_tienda']);
    expect(t.telegram.at(-1)).toContain('Cuenta eliminada por la persona');

    expect((await t.call('POST', `/api/account-notice/${token}/delete`)).status).toBe(409);
    expect((await t.call('POST', `/api/account-notice/${token}/keep`)).status).toBe(409);
  });

  it('enlace del correo: conservar evita el borrado', async () => {
    const t = withStore();
    await runInactiveAccountCleanup(t.env, NOW);
    const token = t.tokenOf('tienda@');
    expect((await t.call('POST', `/api/account-notice/${token}/keep`)).status).toBe(200);
    await runInactiveAccountCleanup(t.env, NOW + 3 * DAY);
    expect(t.db.get("SELECT id FROM user_profiles WHERE id = 'tienda'")).toBeDefined();
    expect(t.clerkDeleted).toEqual([]);
  });
});
