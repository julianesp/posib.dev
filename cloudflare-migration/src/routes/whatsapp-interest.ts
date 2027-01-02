/**
 * «¿Quieres que WhatsApp les recuerde a tus clientes lo que te deben?»
 * Pregunta de interés para los dueños: no activa ni cobra nada.
 * - GET/PUT /api/whatsapp/interest        → la respuesta de la tienda. Va montada
 *   dentro de routes/whatsapp.ts, que ya exige ser el dueño.
 * - GET     /api/admin/whatsapp-interest  → quién respondió qué (superadmin).
 */
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { escapeTelegramHtml, notifySuperadmins } from '../utils/telegram';

const ANSWERS = ['yes', 'no', 'closed'];

export const whatsappInterest = new Hono<AppEnv>();

whatsappInterest.get('/', async (c) => {
  const row = await c.env.DB
    .prepare('SELECT answer FROM whatsapp_interest WHERE tenant_id = ?')
    .bind(c.get('tenant').id)
    .first<{ answer: string }>();
  return c.json({ success: true, data: { answer: row?.answer ?? null } });
});

whatsappInterest.put('/', async (c) => {
  const tenantId = c.get('tenant').id;
  const body = await c.req.json<{ answer?: unknown }>().catch(() => null);
  const answer = String(body?.answer ?? '');
  if (!ANSWERS.includes(answer)) return c.json({ success: false, error: 'Respuesta no válida' }, 400);

  // Cerrar el aviso en otro equipo no borra un sí o un no. Repetir la misma
  // respuesta no cambia nada, así que tampoco vuelve a avisar.
  const saved = await c.env.DB
    .prepare(
      `INSERT INTO whatsapp_interest (tenant_id, answer) VALUES (?, ?)
       ON CONFLICT(tenant_id) DO UPDATE SET answer = excluded.answer, answered_at = datetime('now')
       WHERE excluded.answer != 'closed' AND excluded.answer != whatsapp_interest.answer`
    )
    .bind(tenantId, answer)
    .run();

  if (answer === 'yes' && saved.meta.changes > 0) {
    const store = await c.env.DB
      .prepare('SELECT * FROM user_profiles WHERE id = ?')
      .bind(tenantId)
      .first<Record<string, string | null>>();
    const name = store?.store_name || store?.full_name || store?.email || 'Una tienda';
    const notice = notifySuperadmins(
      c.env.DB,
      `💬 <b>${escapeTelegramHtml(name)}</b> quiere los recordatorios automáticos por WhatsApp.\n\n` +
        'Ya sabe que Meta se los cobra. Mira todas las respuestas en Superadmin → Lo que más usan.',
      c.env.TELEGRAM_BOT_TOKEN
    );
    try {
      c.executionCtx.waitUntil(notice);
    } catch {
      await notice; // fuera de Workers (pruebas) no hay executionCtx
    }
  }
  return c.json({ success: true, data: { answer } });
});

export const whatsappInterestAdmin = new Hono<AppEnv>();

whatsappInterestAdmin.get('/', async (c) => {
  if (!c.get('tenant').is_superadmin) {
    return c.json({ success: false, error: 'No tienes permisos para acceder a esta información' }, 403);
  }
  const { results } = await c.env.DB
    .prepare(
      `SELECT u.*, w.answer AS wa_answer, w.answered_at AS wa_answered_at
       FROM user_profiles u LEFT JOIN whatsapp_interest w ON w.tenant_id = u.id
       WHERE COALESCE(u.is_superadmin, 0) = 0 ORDER BY w.answered_at DESC`
    )
    .all<Record<string, string | null>>();
  return c.json({
    success: true,
    data: results.map((r) => ({
      id: r.id,
      name: r.store_name || r.full_name || r.email || 'Sin nombre',
      answer: r.wa_answer,
      answered_at: r.wa_answered_at,
    })),
  });
});
