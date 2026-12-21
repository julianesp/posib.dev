/**
 * Programa de referidos: "Trae otra tienda y gana un mes gratis" (migración 046).
 *
 * Cómo funciona:
 *  1. Cada tendero tiene un código corto (p. ej. K7XQ2M) y un enlace
 *     posib.dev/?ref=K7XQ2M que comparte por WhatsApp.
 *  2. Quien abre el enlace y crea su cuenta queda registrado como recomendado
 *     (el front guarda el código y llama a POST /claim al entrar al panel).
 *     También puede escribir el código a mano mientras no haya pagado.
 *  3. Cuando la tienda recomendada paga su PRIMER plan, quien la recomendó gana
 *     un mes gratis. Eso pasa dentro de apply-payment (routes/user-profiles.ts),
 *     en el mismo batch que registra el pago: si el pago se aplica, el mes se
 *     suma; si el webhook se repite, no se suma dos veces.
 *
 * Se premia el pago y no el registro para que crear cuentas de mentira no dé
 * meses gratis: cada mes regalado corresponde a una tienda que pagó.
 *
 * GET  /api/referrals/me    -> código, tiendas recomendadas y quién me recomendó
 * POST /api/referrals/claim -> { code } registra quién me recomendó
 *
 * Solo el dueño de la tienda (no los empleados).
 */

import { Hono } from 'hono';
import type { AppEnv, APIResponse } from '../types';
import { isUniqueViolation } from '../utils/payment-reference';

// Sin 0/O ni 1/I/L: el código se dicta y se escribe a mano.
export const REFERRAL_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const REFERRAL_CODE_LENGTH = 6;

export function generateReferralCode(random: (n: number) => Uint8Array = defaultRandom): string {
  const bytes = random(REFERRAL_CODE_LENGTH);
  let code = '';
  for (let i = 0; i < REFERRAL_CODE_LENGTH; i++) {
    code += REFERRAL_CODE_ALPHABET[bytes[i] % REFERRAL_CODE_ALPHABET.length];
  }
  return code;
}

function defaultRandom(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  return bytes;
}

/** "k7x-q2m " -> "K7XQ2M". Devuelve '' si no parece un código. */
export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== REFERRAL_CODE_LENGTH) return '';
  for (const ch of code) if (!REFERRAL_CODE_ALPHABET.includes(ch)) return '';
  return code;
}

type ProfileRow = {
  id: string;
  clerk_user_id: string;
  clerk_user_id_test?: string | null;
  full_name?: string | null;
  store_name?: string | null;
  referral_code?: string | null;
  last_payment_date?: string | null;
};

/** Nombre que se muestra de otra tienda: su nombre o el primer nombre del dueño. */
export function referralDisplayName(p: Pick<ProfileRow, 'store_name' | 'full_name'> | null | undefined): string {
  const store = typeof p?.store_name === 'string' ? p.store_name.trim() : '';
  if (store) return store.slice(0, 60);
  const first = typeof p?.full_name === 'string' ? p.full_name.trim().split(/\s+/)[0] : '';
  return first ? first.slice(0, 40) : 'Una tienda';
}

async function ownProfile(db: D1Database, tenantId: string, clerkUserId: string): Promise<ProfileRow | null> {
  // SELECT *: clerk_user_id_test y store_name existen en producción pero no en el esquema base.
  const p = await db.prepare('SELECT * FROM user_profiles WHERE id = ?').bind(tenantId).first<ProfileRow>();
  if (!p) return null;
  return p.clerk_user_id === clerkUserId || p.clerk_user_id_test === clerkUserId ? p : null;
}

async function ensureCode(db: D1Database, profile: ProfileRow): Promise<string> {
  if (profile.referral_code) return profile.referral_code;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      await db
        .prepare('UPDATE user_profiles SET referral_code = ? WHERE id = ? AND referral_code IS NULL')
        .bind(generateReferralCode(), profile.id)
        .run();
    } catch (error) {
      if (isUniqueViolation(error)) continue; // otra tienda ya tiene ese código: probar otro
      throw error;
    }
    // Releer: si dos pestañas lo crearon a la vez, gana el primero.
    const code = await db
      .prepare('SELECT referral_code FROM user_profiles WHERE id = ?')
      .bind(profile.id)
      .first<string>('referral_code');
    if (code) return code;
  }
  throw new Error('No se pudo crear el código de referido');
}

/** Ya pagó alguna vez (entonces ya no puede decir quién lo recomendó). */
async function hasPaid(db: D1Database, profile: ProfileRow): Promise<boolean> {
  if (profile.last_payment_date) return true;
  const tx = await db
    .prepare(`SELECT 1 AS paid FROM payment_transactions WHERE user_profile_id = ? AND status = 'APPROVED' LIMIT 1`)
    .bind(profile.id)
    .first<{ paid: number }>();
  return !!tx;
}

export interface ReferralSummary {
  code: string;
  referrals: { name: string; created_at: string; rewarded: boolean; rewarded_at: string | null }[];
  free_months_earned: number;
  referred_by: { name: string } | null;
  can_claim: boolean;
}

async function summary(db: D1Database, profile: ProfileRow): Promise<ReferralSummary> {
  const code = await ensureCode(db, profile);

  const rows = await db
    .prepare(
      `SELECT referred_id, created_at, rewarded_at FROM referrals
       WHERE referrer_id = ? ORDER BY created_at DESC LIMIT 200`
    )
    .bind(profile.id)
    .all<{ referred_id: string; created_at: string; rewarded_at: string | null }>();
  const list = rows.results ?? [];

  const ids = list.map((r) => r.referred_id);
  const names = new Map<string, string>();
  if (ids.length) {
    const profiles = await db
      .prepare(`SELECT * FROM user_profiles WHERE id IN (${ids.map(() => '?').join(',')})`)
      .bind(...ids)
      .all<ProfileRow>();
    for (const p of profiles.results ?? []) names.set(p.id, referralDisplayName(p));
  }

  const mine = await db
    .prepare('SELECT referrer_id FROM referrals WHERE referred_id = ?')
    .bind(profile.id)
    .first<{ referrer_id: string }>();
  let referredBy: ReferralSummary['referred_by'] = null;
  if (mine) {
    const r = await db.prepare('SELECT * FROM user_profiles WHERE id = ?').bind(mine.referrer_id).first<ProfileRow>();
    referredBy = { name: referralDisplayName(r) };
  }

  return {
    code,
    referrals: list.map((r) => ({
      name: names.get(r.referred_id) ?? 'Una tienda',
      created_at: r.created_at,
      rewarded: !!r.rewarded_at,
      rewarded_at: r.rewarded_at,
    })),
    free_months_earned: list.filter((r) => r.rewarded_at).length,
    referred_by: referredBy,
    can_claim: !mine && !(await hasPaid(db, profile)),
  };
}

const app = new Hono<AppEnv>();

app.get('/me', async (c) => {
  try {
    const me = await ownProfile(c.env.DB, c.get('tenant').id, c.get('clerkUserId'));
    if (!me) {
      return c.json<APIResponse<null>>({ success: false, error: 'Solo el dueño de la tienda', data: null }, 403);
    }
    return c.json<APIResponse<ReferralSummary>>({ success: true, data: await summary(c.env.DB, me) });
  } catch (error) {
    console.error('[referrals] Error leyendo los referidos:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudieron leer tus referidos', data: null }, 500);
  }
});

app.post('/claim', async (c) => {
  try {
    const db = c.env.DB;
    const me = await ownProfile(db, c.get('tenant').id, c.get('clerkUserId'));
    if (!me) {
      return c.json<APIResponse<null>>({ success: false, error: 'Solo el dueño de la tienda', data: null }, 403);
    }

    const body = await c.req.json().catch(() => ({} as Record<string, unknown>));
    const code = normalizeReferralCode((body as { code?: unknown }).code);
    if (!code) {
      return c.json<APIResponse<null>>({ success: false, error: 'Ese código no es válido. Son 6 letras y números.', data: null }, 400);
    }

    const referrer = await db
      .prepare('SELECT * FROM user_profiles WHERE referral_code = ?')
      .bind(code)
      .first<ProfileRow>();
    if (!referrer) {
      return c.json<APIResponse<null>>({ success: false, error: 'No encontramos ninguna tienda con ese código.', data: null }, 404);
    }
    if (referrer.id === me.id) {
      return c.json<APIResponse<null>>({ success: false, error: 'Ese es tu propio código. Compártelo con otra tienda.', data: null }, 400);
    }

    const existing = await db
      .prepare('SELECT referrer_id FROM referrals WHERE referred_id = ?')
      .bind(me.id)
      .first<{ referrer_id: string }>();
    if (existing) {
      return c.json<APIResponse<null>>({ success: false, error: 'Ya quedó registrado quién te recomendó.', data: null }, 409);
    }
    if (await hasPaid(db, me)) {
      return c.json<APIResponse<null>>({
        success: false,
        error: 'El código se usa antes del primer pago, y tu tienda ya pagó.',
        data: null,
      }, 409);
    }
    // Dos tiendas no se recomiendan entre sí (sería un mes gratis para cada una sin traer a nadie).
    const reverse = await db
      .prepare('SELECT 1 AS x FROM referrals WHERE referrer_id = ? AND referred_id = ?')
      .bind(me.id, referrer.id)
      .first();
    if (reverse) {
      return c.json<APIResponse<null>>({ success: false, error: 'Esa tienda ya entró con tu código.', data: null }, 409);
    }

    try {
      await db
        .prepare('INSERT INTO referrals (id, referrer_id, referred_id, code, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(`ref_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`, referrer.id, me.id, code, new Date().toISOString())
        .run();
    } catch (error) {
      if (isUniqueViolation(error)) {
        return c.json<APIResponse<null>>({ success: false, error: 'Ya quedó registrado quién te recomendó.', data: null }, 409);
      }
      throw error;
    }

    return c.json<APIResponse<ReferralSummary>>({ success: true, data: await summary(db, me) });
  } catch (error) {
    console.error('[referrals] Error registrando el código:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo registrar el código', data: null }, 500);
  }
});

export default app;
