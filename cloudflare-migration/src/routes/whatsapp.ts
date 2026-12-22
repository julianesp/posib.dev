/**
 * WhatsApp del tendero (autenticado, solo el dueño de la tienda).
 *
 * Rutas (bajo /api/whatsapp):
 *   GET    /status    -> conexión actual (sin el token) + estado de la plantilla
 *   POST   /connect   -> { code, waba_id, phone_number_id, coexistence? } del Embedded Signup
 *   PATCH  /settings  -> { enabled } enciende/apaga los recordatorios automáticos
 *   DELETE /          -> desconecta (borra el token guardado)
 *
 * El envío lo hace el cron de recordatorios de fiado (routes/email.ts).
 */

import { Hono } from 'hono';
import type { AppEnv } from '../types';
import {
  encryptSecret,
  decryptSecret,
  exchangeCodeForToken,
  subscribeAppToWaba,
  registerPhoneNumber,
  getPhoneNumberInfo,
  ensureReminderTemplate,
  getReminderTemplateStatus,
  GraphError,
} from '../utils/whatsapp';

const app = new Hono<AppEnv>();

// Hasta que Meta apruebe la app, solo el superadmin puede conectar WhatsApp
// (para grabar la revisión); a las demás tiendas les sale "Muy pronto".
function whatsappEnabledFor(c: any): boolean {
  const keys = !!(c.env.META_APP_ID && c.env.META_APP_SECRET && c.env.WHATSAPP_TOKEN_KEY);
  if (!keys) return false;
  if (c.env.WHATSAPP_PUBLIC === '1') return true;
  const tenant = c.get('tenant');
  if (tenant?.is_superadmin === true) return true;
  const beta = String(c.env.WHATSAPP_BETA_TENANTS || '').split(',').map((s: string) => s.trim());
  return !!tenant?.id && beta.includes(tenant.id);
}

const ID_RE = /^\d{5,30}$/;

async function isStoreOwner(db: D1Database, tenantId: string, clerkUserId: string): Promise<boolean> {
  if (!clerkUserId || clerkUserId === 'internal-webhook') return false;
  const owner = await db
    // SELECT *: clerk_user_id_test (cuenta de prueba en dev) existe en producción pero no en el esquema base.
    .prepare('SELECT * FROM user_profiles WHERE id = ?')
    .bind(tenantId)
    .first<{ clerk_user_id: string; clerk_user_id_test?: string | null }>();
  return !!owner && (owner.clerk_user_id === clerkUserId || owner.clerk_user_id_test === clerkUserId);
}

function publicConnection(row: any) {
  if (!row) return null;
  return {
    phone_number_id: row.phone_number_id,
    display_phone_number: row.display_phone_number,
    verified_name: row.verified_name,
    coexistence: row.coexistence === 1,
    template_status: row.template_status,
    enabled: row.enabled === 1,
    last_error: row.last_error,
    connected_at: row.connected_at,
  };
}

function errorMessage(err: unknown): string {
  if (err instanceof GraphError) return err.message;
  return err instanceof Error ? err.message : 'Error desconocido';
}

// Solo el dueño: un empleado no puede conectar ni desconectar el número de la tienda.
app.use('*', async (c, next) => {
  const tenant = c.get('tenant');
  if (!tenant?.id) return c.json({ success: false, error: 'No tenant' }, 400);
  if (!(await isStoreOwner(c.env.DB, tenant.id, c.get('clerkUserId')))) {
    return c.json({ success: false, error: 'Solo el dueño de la tienda puede configurar WhatsApp' }, 403);
  }
  await next();
});

app.get('/status', async (c) => {
  const tenantId = c.get('tenant').id;
  const row: any = await c.env.DB
    .prepare('SELECT * FROM whatsapp_connections WHERE user_profile_id = ?')
    .bind(tenantId)
    .first();

  // Si la plantilla seguía en revisión, se consulta otra vez a Meta.
  if (row && row.template_status !== 'APPROVED') {
    try {
      const token = await decryptSecret(row.access_token_enc, c.env.WHATSAPP_TOKEN_KEY);
      const status = await getReminderTemplateStatus(row.waba_id, token);
      if (status && status !== row.template_status) {
        await c.env.DB
          .prepare(`UPDATE whatsapp_connections SET template_status = ?, updated_at = datetime('now') WHERE user_profile_id = ?`)
          .bind(status, tenantId)
          .run();
        row.template_status = status;
      }
    } catch (err) {
      console.error('WhatsApp: no se pudo refrescar la plantilla', err);
    }
  }

  return c.json({
    success: true,
    data: {
      available: whatsappEnabledFor(c),
      connection: publicConnection(row),
    },
  });
});

app.post('/connect', async (c) => {
  if (!whatsappEnabledFor(c)) {
    return c.json({ success: false, error: 'WhatsApp todavía no está disponible.' }, 403);
  }
  const tenantId = c.get('tenant').id;
  const body = await c.req
    .json<{ code?: string; waba_id?: string; phone_number_id?: string; coexistence?: boolean }>()
    .catch(() => ({} as any));

  const code = String(body.code || '').trim();
  const wabaId = String(body.waba_id || '').trim();
  const phoneNumberId = String(body.phone_number_id || '').trim();
  const coexistence = body.coexistence === true;
  if (!code || !ID_RE.test(wabaId) || !ID_RE.test(phoneNumberId)) {
    return c.json({ success: false, error: 'Faltan datos de la conexión con WhatsApp. Intenta de nuevo.' }, 400);
  }

  let token: string;
  try {
    token = await exchangeCodeForToken(code, c.env.META_APP_ID, c.env.META_APP_SECRET);
  } catch (err) {
    console.error('WhatsApp: fallo el intercambio del code', err);
    return c.json({ success: false, error: `Meta no aceptó la conexión: ${errorMessage(err)}` }, 502);
  }

  const warnings: string[] = [];

  try {
    await subscribeAppToWaba(wabaId, token);
  } catch (err) {
    warnings.push(`suscripción: ${errorMessage(err)}`);
  }

  // Número nuevo: hay que registrarlo en la Cloud API con un PIN de dos pasos.
  // Con coexistencia el número ya funciona en la app WhatsApp Business.
  let pinEnc: string | null = null;
  if (!coexistence) {
    const pin = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    try {
      await registerPhoneNumber(phoneNumberId, token, pin);
      pinEnc = await encryptSecret(pin, c.env.WHATSAPP_TOKEN_KEY);
    } catch (err) {
      warnings.push(`registro del número: ${errorMessage(err)}`);
    }
  }

  let info: { display_phone_number?: string; verified_name?: string } = {};
  try {
    info = await getPhoneNumberInfo(phoneNumberId, token);
  } catch (err) {
    warnings.push(`datos del número: ${errorMessage(err)}`);
  }

  let templateStatus: string | null = null;
  try {
    templateStatus = await ensureReminderTemplate(wabaId, token);
  } catch (err) {
    warnings.push(`plantilla: ${errorMessage(err)}`);
  }

  const tokenEnc = await encryptSecret(token, c.env.WHATSAPP_TOKEN_KEY);
  await c.env.DB
    .prepare(
      `INSERT INTO whatsapp_connections
         (user_profile_id, waba_id, phone_number_id, display_phone_number, verified_name,
          access_token_enc, two_step_pin_enc, coexistence, template_status, enabled, last_error,
          connected_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, datetime('now'), datetime('now'))
       ON CONFLICT(user_profile_id) DO UPDATE SET
         waba_id = excluded.waba_id,
         phone_number_id = excluded.phone_number_id,
         display_phone_number = excluded.display_phone_number,
         verified_name = excluded.verified_name,
         access_token_enc = excluded.access_token_enc,
         two_step_pin_enc = COALESCE(excluded.two_step_pin_enc, whatsapp_connections.two_step_pin_enc),
         coexistence = excluded.coexistence,
         template_status = excluded.template_status,
         enabled = 1,
         last_error = excluded.last_error,
         connected_at = datetime('now'),
         updated_at = datetime('now')`
    )
    .bind(
      tenantId,
      wabaId,
      phoneNumberId,
      info.display_phone_number || null,
      info.verified_name || null,
      tokenEnc,
      pinEnc,
      coexistence ? 1 : 0,
      templateStatus,
      warnings.length ? warnings.join(' | ') : null
    )
    .run();

  const row = await c.env.DB
    .prepare('SELECT * FROM whatsapp_connections WHERE user_profile_id = ?')
    .bind(tenantId)
    .first();
  return c.json({ success: true, data: publicConnection(row), warnings });
});

app.patch('/settings', async (c) => {
  const tenantId = c.get('tenant').id;
  const body = await c.req.json<{ enabled?: boolean }>().catch(() => ({} as any));
  if (typeof body.enabled !== 'boolean') {
    return c.json({ success: false, error: 'Falta "enabled"' }, 400);
  }
  const res = await c.env.DB
    .prepare(`UPDATE whatsapp_connections SET enabled = ?, updated_at = datetime('now') WHERE user_profile_id = ?`)
    .bind(body.enabled ? 1 : 0, tenantId)
    .run();
  if (!res.meta?.changes) return c.json({ success: false, error: 'No hay WhatsApp conectado' }, 404);
  return c.json({ success: true });
});

app.delete('/', async (c) => {
  const tenantId = c.get('tenant').id;
  await c.env.DB
    .prepare('DELETE FROM whatsapp_connections WHERE user_profile_id = ?')
    .bind(tenantId)
    .run();
  return c.json({ success: true });
});

export default app;
