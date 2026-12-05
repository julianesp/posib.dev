/**
 * "Mostrar mi tienda en posib.dev" (migración 039, columnas landing_* de la 014).
 *
 * Tendero (Configuración):
 *   GET  /api/landing-listings/mine  -> estado de su solicitud + datos sugeridos
 *   PUT  /api/landing-listings/mine  -> { publish, location?, image_url? }
 *        publish=true: queda 'pending' y se avisa por Telegram al superadmin.
 *        publish=false: se quita de la página de inicio.
 *
 * Superadmin:
 *   GET  /api/landing-listings/admin             -> solicitudes (pendientes primero)
 *   POST /api/landing-listings/admin/:id         -> { action: 'approve' | 'reject' }
 *
 * La lista pública de aprobadas está en GET /stats/landing-stores (sin auth).
 */

import { Hono, type Context } from 'hono';
import type { AppEnv, APIResponse, Env } from '../types';
import { escapeTelegramHtml, getTenantChatIds, sendTelegramMessage } from '../utils/telegram';

export type LandingStatus = 'pending' | 'approved' | 'rejected' | null;

export interface LandingListing {
  id: string;
  store_name: string;
  status: LandingStatus;
  location: string | null;
  image_url: string | null;
  requested_at: string | null;
  /** Sugerencias tomadas de lo que el tendero ya guardó en Tienda online. */
  suggested_location: string | null;
  suggested_image_url: string | null;
}

interface ProfileRow {
  id: string;
  store_name: string | null;
  full_name: string | null;
  email: string | null;
  store_city: string | null;
  store_logo_url: string | null;
  landing_status: string | null;
  landing_location: string | null;
  landing_image_url: string | null;
  landing_requested_at: string | null;
  telegram_chat_id: string | null;
}

const FIELDS = `id, store_name, full_name, email, store_city, store_logo_url, landing_status,
  landing_location, landing_image_url, landing_requested_at, telegram_chat_id`;

function toListing(row: ProfileRow): LandingListing {
  return {
    id: row.id,
    store_name: row.store_name?.trim() || row.full_name?.trim() || 'Tienda',
    status: (row.landing_status as LandingStatus) ?? null,
    location: row.landing_location,
    image_url: row.landing_image_url,
    requested_at: row.landing_requested_at,
    suggested_location: row.store_city,
    suggested_image_url: row.store_logo_url,
  };
}

/** Solo URLs https (la foto se muestra en la página pública). */
function cleanUrl(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return /^https:\/\/[^\s"'<>]+$/i.test(s) ? s.slice(0, 500) : null;
}

function cleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[<>]/g, '').trim();
  return s ? s.slice(0, max) : null;
}

const app = new Hono<AppEnv>();

app.get('/mine', async (c) => {
  const tenant = c.get('tenant');
  const row = await c.env.DB
    .prepare(`SELECT ${FIELDS} FROM user_profiles WHERE id = ?`)
    .bind(tenant.id)
    .first<ProfileRow>();
  if (!row) return c.json<APIResponse<null>>({ success: false, error: 'Perfil no encontrado', data: null }, 404);
  return c.json<APIResponse<LandingListing>>({ success: true, data: toListing(row) });
});

app.put('/mine', async (c) => {
  const tenant = c.get('tenant');
  try {
    const body = (await c.req.json().catch(() => ({}))) as {
      publish?: unknown;
      location?: unknown;
      image_url?: unknown;
    };
    const now = new Date().toISOString();

    if (body.publish !== true) {
      await c.env.DB
        .prepare(
          `UPDATE user_profiles SET landing_status = NULL, landing_enabled = 0, updated_at = ? WHERE id = ?`
        )
        .bind(now, tenant.id)
        .run();
    } else {
      const location = cleanText(body.location, 80);
      if (!location) {
        return c.json<APIResponse<null>>({ success: false, error: 'Escribe el municipio de la tienda', data: null }, 400);
      }
      const image = cleanUrl(body.image_url);
      // Cada solicitud nueva (o cambio de foto/municipio) vuelve a revisión.
      await c.env.DB
        .prepare(
          `UPDATE user_profiles
           SET landing_status = 'pending', landing_enabled = 0, landing_location = ?,
               landing_image_url = ?, landing_requested_at = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(location, image, now, now, tenant.id)
        .run();
    }

    const row = await c.env.DB
      .prepare(`SELECT ${FIELDS} FROM user_profiles WHERE id = ?`)
      .bind(tenant.id)
      .first<ProfileRow>();
    const listing = toListing(row!);

    if (listing.status === 'pending') {
      const notify = notifyAdminsOfRequest(c.env, listing, row!.email).catch((error) =>
        console.error('[landing-listings] Aviso por Telegram falló:', error)
      );
      try {
        c.executionCtx.waitUntil(notify);
      } catch {
        await notify; // fuera de Workers (pruebas) no hay executionCtx
      }
    }

    return c.json<APIResponse<LandingListing>>({ success: true, data: listing });
  } catch (error) {
    console.error('[landing-listings] Error guardando solicitud:', error);
    return c.json<APIResponse<null>>({ success: false, error: 'No se pudo guardar', data: null }, 500);
  }
});

/** Aviso por Telegram a los superadmins: hay una tienda por publicar. */
export async function notifyAdminsOfRequest(
  env: Env,
  listing: LandingListing,
  email: string | null
): Promise<number> {
  const admins = await env.DB.prepare(
    `SELECT telegram_chat_id FROM user_profiles
     WHERE is_superadmin = 1 AND telegram_chat_id IS NOT NULL AND telegram_chat_id != ''
       AND COALESCE(telegram_enabled, 1) != 0`
  ).all<{ telegram_chat_id: string }>();
  const chatIds = (admins.results || []).map((r) => r.telegram_chat_id);
  if (chatIds.length === 0) return 0;

  const text =
    `🏪 <b>Tienda por publicar en la página de inicio</b>\n` +
    `\n<b>${escapeTelegramHtml(listing.store_name)}</b>` +
    (listing.location ? ` · ${escapeTelegramHtml(listing.location)}` : '') +
    (email ? `\n${escapeTelegramHtml(email)}` : '') +
    (listing.image_url ? '\n📷 Con foto' : '\n<i>Sin foto (saldrá con un ícono).</i>') +
    `\n\nApruébala en Superadmin → Tiendas en el inicio:\nhttps://posib.dev/dashboard/admin/tiendas-inicio`;

  let sent = 0;
  for (const chatId of chatIds) {
    const result = await sendTelegramMessage(chatId, text, env.TELEGRAM_BOT_TOKEN);
    if (result.success) sent++;
  }
  return sent;
}

// ============================================
// Superadmin
// ============================================

function denyIfNotSuperAdmin(c: Context<AppEnv>): Response | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (!(c.get('tenant') as any).is_superadmin) {
    return c.json<APIResponse<null>>({ success: false, error: 'Solo el superadmin', data: null }, 403);
  }
  return null;
}

app.get('/admin', async (c) => {
  const denied = denyIfNotSuperAdmin(c);
  if (denied) return denied;
  const { results } = await c.env.DB
    .prepare(
      `SELECT ${FIELDS} FROM user_profiles WHERE landing_status IS NOT NULL
       ORDER BY CASE landing_status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
                landing_requested_at DESC`
    )
    .all<ProfileRow>();
  return c.json<APIResponse<(LandingListing & { email: string | null })[]>>({
    success: true,
    data: (results ?? []).map((r) => ({ ...toListing(r), email: r.email })),
  });
});

app.post('/admin/:id', async (c) => {
  const denied = denyIfNotSuperAdmin(c);
  if (denied) return denied;
  const body = (await c.req.json().catch(() => ({}))) as { action?: unknown };
  const action = body.action;
  if (action !== 'approve' && action !== 'reject') {
    return c.json<APIResponse<null>>({ success: false, error: 'Acción inválida', data: null }, 400);
  }
  const id = c.req.param('id');
  const row = await c.env.DB
    .prepare(`SELECT ${FIELDS} FROM user_profiles WHERE id = ? AND landing_status IS NOT NULL`)
    .bind(id)
    .first<ProfileRow>();
  if (!row) return c.json<APIResponse<null>>({ success: false, error: 'Solicitud no encontrada', data: null }, 404);

  const approve = action === 'approve';
  await c.env.DB
    .prepare(`UPDATE user_profiles SET landing_status = ?, landing_enabled = ?, updated_at = ? WHERE id = ?`)
    .bind(approve ? 'approved' : 'rejected', approve ? 1 : 0, new Date().toISOString(), id)
    .run();

  // Avisar al tendero por su Telegram (si lo tiene conectado). No bloquea.
  const tell = (async () => {
    const chatIds = await getTenantChatIds(c.env.DB, id, row.telegram_chat_id);
    if (chatIds.length === 0 || !approve) return;
    const text =
      `🎉 <b>¡Tu tienda ya aparece en posib.dev!</b>\n\n` +
      `${escapeTelegramHtml(row.store_name || 'Tu tienda')} sale en la página de inicio, en "Tiendas que ya confían en posib.dev".\nhttps://posib.dev`;
    for (const chatId of chatIds) await sendTelegramMessage(chatId, text, c.env.TELEGRAM_BOT_TOKEN);
  })().catch((error) => console.error('[landing-listings] Aviso al tendero falló:', error));
  try {
    c.executionCtx.waitUntil(tell);
  } catch {
    await tell;
  }

  return c.json<APIResponse<null>>({ success: true, data: null });
});

export default app;
