/**
 * "Te extrañamos": saludo automático por WhatsApp a los clientes que dejaron
 * de venir, desde el número que el tendero conectó (routes/whatsapp.ts).
 *
 * Reglas (para no molestar ni gastarle plata al tendero):
 * - Solo clientes que aceptaron saludos por WhatsApp (whatsapp_promo_opt_in).
 * - Cuando llevan `comeback_days` (15 por defecto) sin comprar, y hasta el
 *   triple de eso: a quien se fue hace un año no se le escribe de la nada.
 * - Una sola vez por ausencia (UNIQUE en whatsapp_comeback_log por el día de
 *   su última compra). Si vuelve y se vuelve a ir, se le puede escribir otra vez.
 * - Nunca en domingo y como máximo MAX_PER_DAY por tienda al día.
 * - Plantilla aprobada por Meta y tienda con suscripción activa o en prueba.
 *
 * La lógica pura (fechas, a quién toca, texto) no toca la red ni la base.
 */

import type { Env } from '../types';
import { colombiaDate } from './debt-reminders';
import {
  colombiaWeekday,
  connectionToken,
  normalizeWhatsAppPhone,
  sendTemplate,
  type TemplateDef,
} from './whatsapp';

export const DEFAULT_COMEBACK_DAYS = 15;
export const MIN_COMEBACK_DAYS = 7;
export const MAX_COMEBACK_DAYS = 60;
/** Frase del tendero dentro del mensaje: corta para que el mensaje siga siendo corto. */
export const MAX_COMEBACK_NOTE = 80;
export const DEFAULT_COMEBACK_NOTE = 'Pásate cuando quieras, aquí te esperamos.';
/** Tope diario por tienda (un número nuevo de WhatsApp arranca con 250 al día). */
export const MAX_PER_DAY = 50;

/** {{1}} cliente, {{2}} tienda, {{3}} frase del tendero. */
export const COMEBACK_TEMPLATE: TemplateDef = {
  name: 'te_extranamos',
  language: 'es',
  category: 'MARKETING',
  body:
    'Hola {{1}}, te saluda {{2}}. Hace días no te vemos y te extrañamos. {{3}} ' +
    'Si no quieres recibir más mensajes, respóndenos NO.',
  example: ['María', 'Tienda Don José', DEFAULT_COMEBACK_NOTE],
};

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Lógica pura
// ---------------------------------------------------------------------------

/** Fecha guardada en D1 ('YYYY-MM-DD HH:MM:SS' en UTC o ISO) como instante. */
export function parseDbDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const text = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(value) ? `${value.replace(' ', 'T')}Z` : value;
  const t = Date.parse(text);
  return Number.isNaN(t) ? null : new Date(t);
}

/** Días completos entre dos fechas de Colombia 'YYYY-MM-DD'. */
export function daysBetween(fromDay: string, toDay: string): number {
  return Math.round((Date.parse(`${toDay}T12:00:00Z`) - Date.parse(`${fromDay}T12:00:00Z`)) / DAY_MS);
}

/** Días de espera válidos (entero entre 7 y 60); si no, null. */
export function cleanComebackDays(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isInteger(n) || n < MIN_COMEBACK_DAYS || n > MAX_COMEBACK_DAYS) return null;
  return n;
}

/**
 * Frase del tendero lista para la plantilla: sin saltos de línea ni espacios
 * de más (WhatsApp los rechaza). Vacía = null (se usa la frase de siempre).
 * Devuelve undefined si es demasiado larga.
 */
export function cleanComebackNote(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  const text = String(value).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  if (text.length > MAX_COMEBACK_NOTE) return undefined;
  return text;
}

/** Valores de la plantilla, en orden. */
export function buildComebackParams(input: {
  customerName: string;
  storeName: string;
  note?: string | null;
}): string[] {
  const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
  const firstName = clean(input.customerName || '').split(' ')[0] || 'vecino';
  return [firstName, clean(input.storeName || '') || 'tu tienda', cleanComebackNote(input.note) || DEFAULT_COMEBACK_NOTE];
}

/** El mensaje tal como le llega al cliente (para mostrárselo al tendero). */
export function renderComebackMessage(params: string[]): string {
  return COMEBACK_TEMPLATE.body.replace(/\{\{(\d)\}\}/g, (_m, i) => params[Number(i) - 1] ?? '');
}

export interface ComebackCandidate {
  id: string;
  name: string;
  phone: string | null;
  last_sale_at: string | null;
}

export interface ComebackTarget {
  id: string;
  name: string;
  to: string;
  lastSaleOn: string;
  daysSince: number;
}

/**
 * A quién le toca hoy: lleva entre `days` y `days * 3` días sin comprar y
 * tiene un celular válido. Los que se fueron hace menos tiempo van primero
 * (son los más fáciles de recuperar).
 */
export function pickComebackTargets(
  candidates: ComebackCandidate[],
  days: number,
  now: Date = new Date()
): ComebackTarget[] {
  const today = colombiaDate(now);
  const out: ComebackTarget[] = [];
  for (const c of candidates) {
    const last = parseDbDate(c.last_sale_at);
    if (!last) continue;
    const to = normalizeWhatsAppPhone(c.phone);
    if (!to) continue;
    const lastSaleOn = colombiaDate(last);
    const daysSince = daysBetween(lastSaleOn, today);
    if (daysSince < days || daysSince > days * 3) continue;
    out.push({ id: c.id, name: c.name, to, lastSaleOn, daysSince });
  }
  return out.sort((a, b) => a.daysSince - b.daysSince);
}

// ---------------------------------------------------------------------------
// Envío (cron)
// ---------------------------------------------------------------------------

/** Saludos de UNA tienda. Un fallo se queda en esta tienda. */
export async function sendComebackMessages(
  env: Pick<Env, 'DB' | 'WHATSAPP_TOKEN_KEY' | 'WHATSAPP_SYSTEM_TOKEN' | 'WHATSAPP_TEST_WABA_ID'>,
  conn: any,
  storeName: string,
  now: Date = new Date()
): Promise<{ sent: number; failed: number }> {
  const result = { sent: 0, failed: 0 };
  if (colombiaWeekday(now) === 0) return result;
  const tenantId: string = conn.user_profile_id;
  const days = cleanComebackDays(conn.comeback_days) ?? DEFAULT_COMEBACK_DAYS;

  const { results } = await env.DB
    .prepare(
      `SELECT c.id, c.name, c.phone, MAX(s.created_at) AS last_sale_at
       FROM customers c
       JOIN sales s ON s.tenant_id = c.tenant_id AND s.customer_id = c.id
       WHERE c.tenant_id = ?
         AND c.whatsapp_promo_opt_in = 1
         AND c.phone IS NOT NULL AND c.phone != ''
         AND (s.status IS NULL OR s.status != 'cancelada')
       GROUP BY c.id, c.name, c.phone`
    )
    .bind(tenantId)
    .all<ComebackCandidate>();

  const targets = pickComebackTargets(results || [], days, now);
  if (targets.length === 0) return result;

  const sentOn = colombiaDate(now);
  const already = await env.DB
    .prepare(`SELECT COUNT(*) AS n FROM whatsapp_comeback_log WHERE tenant_id = ? AND sent_on = ?`)
    .bind(tenantId, sentOn)
    .first<{ n: number }>();
  let budget = MAX_PER_DAY - (Number(already?.n) || 0);
  if (budget <= 0) return result;

  let token: string;
  try {
    token = await connectionToken(env, conn);
  } catch (err) {
    console.error(`WhatsApp (te extrañamos): no se pudo descifrar el token de ${tenantId}`, err);
    return result;
  }

  for (const target of targets) {
    if (budget <= 0) break;
    // Reserva antes de llamar a Meta: si ya se le escribió en esta ausencia, no se repite.
    const logId = crypto.randomUUID();
    const reserved = await env.DB
      .prepare(
        `INSERT OR IGNORE INTO whatsapp_comeback_log
           (id, tenant_id, customer_id, last_sale_on, sent_on, days_since, status)
         VALUES (?, ?, ?, ?, ?, ?, 'pending')`
      )
      .bind(logId, tenantId, target.id, target.lastSaleOn, sentOn, target.daysSince)
      .run();
    if (!reserved.meta?.changes) continue;
    budget--;

    try {
      const messageId = await sendTemplate(
        conn.phone_number_id,
        token,
        target.to,
        COMEBACK_TEMPLATE,
        buildComebackParams({ customerName: target.name, storeName, note: conn.comeback_note })
      );
      await env.DB
        .prepare(`UPDATE whatsapp_comeback_log SET status = 'sent', wa_message_id = ? WHERE id = ?`)
        .bind(messageId, logId)
        .run();
      result.sent++;
    } catch (err) {
      const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
      await env.DB
        .prepare(`UPDATE whatsapp_comeback_log SET status = 'failed', error = ? WHERE id = ?`)
        .bind(message, logId)
        .run();
      await env.DB
        .prepare(`UPDATE whatsapp_connections SET last_error = ?, updated_at = datetime('now') WHERE user_profile_id = ?`)
        .bind(message, tenantId)
        .run();
      result.failed++;
    }
  }
  return result;
}

/**
 * Cron diario (10 a. m. Colombia): todas las tiendas con el saludo encendido
 * y la plantilla aprobada. Si la migración 051 no está aplicada, no hace nada.
 */
export async function runWhatsAppComeback(env: Env, now: Date = new Date()) {
  const totals = { stores: 0, sent: 0, failed: 0 };
  if (colombiaWeekday(now) === 0) return totals;

  let conns: any[] = [];
  try {
    const { results } = await env.DB
      .prepare(
        `SELECT wc.*, up.store_name
         FROM whatsapp_connections wc
         JOIN user_profiles up ON up.id = wc.user_profile_id
         WHERE wc.comeback_enabled = 1
           AND wc.comeback_template_status = 'APPROVED'
           AND up.subscription_status IN ('active', 'trial')`
      )
      .all();
    conns = (results as any[]) || [];
  } catch (err) {
    console.error('WhatsApp (te extrañamos): falta la migración 051', err);
    return totals;
  }

  for (const conn of conns) {
    try {
      const r = await sendComebackMessages(env, conn, conn.store_name || '', now);
      totals.stores++;
      totals.sent += r.sent;
      totals.failed += r.failed;
    } catch (err) {
      console.error(`WhatsApp (te extrañamos): error en ${conn.user_profile_id}`, err);
    }
  }
  return totals;
}
