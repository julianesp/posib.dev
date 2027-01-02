/**
 * WhatsApp del tendero (autenticado, solo el dueño de la tienda).
 *
 * Rutas (bajo /api/whatsapp):
 *   GET    /status    -> conexión actual (sin el token) + estado de la plantilla
 *   POST   /connect   -> { code, waba_id, phone_number_id, coexistence? } del Embedded Signup
 *   PATCH  /settings  -> { enabled } enciende/apaga los recordatorios automáticos
 *   PATCH  /comeback  -> { enabled?, days?, note? } saludo "te extrañamos" (migración 051)
 *   GET    /comeback/recent -> saludos enviados en los últimos 60 días
 *   GET/PUT /owner-alerts -> celular del dueño para avisos de autorizaciones (migración 052)
 *   DELETE /          -> desconecta (borra el token guardado)
 *
 * El envío lo hace el cron de recordatorios de fiado (routes/email.ts) y el
 * de "te extrañamos" (utils/whatsapp-comeback.ts).
 */

import { whatsappInterest } from './whatsapp-interest';
import { Hono } from 'hono';
import type { AppEnv } from '../types';
import {
  encryptSecret,
  decryptSecret,
  exchangeCodeForToken,
  subscribeAppToWaba,
  registerPhoneNumber,
  findPhoneNumberId,
  getPhoneNumberInfo,
  ensureReminderTemplate,
  getReminderTemplateStatus,
  GraphError,
  normalizeWhatsAppPhone,
  connectionToken,
  storeLongLivedTestToken,
  sendReminderTemplate,
  buildReminderParams,
  ensureTemplate,
  getTemplateStatus,
  sendTemplate,
} from '../utils/whatsapp';
import {
  COMEBACK_TEMPLATE,
  DEFAULT_COMEBACK_DAYS,
  DEFAULT_COMEBACK_NOTE,
  MAX_COMEBACK_NOTE,
  MIN_COMEBACK_DAYS,
  MAX_COMEBACK_DAYS,
  buildComebackParams,
  cleanComebackDays,
  cleanComebackNote,
  renderComebackMessage,
} from '../utils/whatsapp-comeback';
import { ownerAlertsAvailable } from '../utils/owner-whatsapp-alerts';
import { colombiaDate } from '../utils/debt-reminders';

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

/** Superadmin o tienda de WHATSAPP_BETA_TENANTS: puede usar el número de prueba de Meta. */
function isWhatsAppTester(c: any): boolean {
  const tenant = c.get('tenant');
  if (tenant?.is_superadmin === true) return true;
  const beta = String(c.env.WHATSAPP_BETA_TENANTS || '').split(',').map((s: string) => s.trim());
  return !!tenant?.id && beta.includes(tenant.id);
}

async function isStoreOwner(db: D1Database, tenantId: string, clerkUserId: string): Promise<boolean> {
  if (!clerkUserId || clerkUserId === 'internal-webhook') return false;
  const owner = await db
    // SELECT *: clerk_user_id_test (cuenta de prueba en dev) existe en producción pero no en el esquema base.
    .prepare('SELECT * FROM user_profiles WHERE id = ?')
    .bind(tenantId)
    .first<{ clerk_user_id: string; clerk_user_id_test?: string | null }>();
  return !!owner && (owner.clerk_user_id === clerkUserId || owner.clerk_user_id_test === clerkUserId);
}

/** Nombre de la tienda (SELECT *: la columna no está en el esquema base de pruebas). */
async function storeNameOf(db: D1Database, tenantId: string): Promise<string | null> {
  const profile = await db
    .prepare('SELECT * FROM user_profiles WHERE id = ?')
    .bind(tenantId)
    .first<{ store_name?: string | null }>();
  return profile?.store_name ?? null;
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
    comeback: publicComeback(row),
  };
}

/** Ajustes del saludo "te extrañamos" (null si falta la migración 051). */
function publicComeback(row: any) {
  if (row.comeback_enabled === undefined) return null;
  return {
    enabled: row.comeback_enabled === 1,
    days: cleanComebackDays(row.comeback_days) ?? DEFAULT_COMEBACK_DAYS,
    note: row.comeback_note ?? null,
    template_status: row.comeback_template_status ?? null,
    preview: renderComebackMessage(
      buildComebackParams({ customerName: 'María', storeName: row.store_name || row.verified_name || 'tu tienda', note: row.comeback_note })
    ),
    default_note: DEFAULT_COMEBACK_NOTE,
    max_note: MAX_COMEBACK_NOTE,
    min_days: MIN_COMEBACK_DAYS,
    max_days: MAX_COMEBACK_DAYS,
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

app.route('/interest', whatsappInterest);

app.get('/status', async (c) => {
  const tenantId = c.get('tenant').id;
  const row: any = await c.env.DB
    .prepare(
      'SELECT * FROM whatsapp_connections WHERE user_profile_id = ?'
    )
    .bind(tenantId)
    .first();
  if (row) row.store_name = await storeNameOf(c.env.DB, tenantId);

  // Si la plantilla seguía en revisión, se consulta otra vez a Meta.
  if (row && row.template_status !== 'APPROVED') {
    try {
      const token = await connectionToken(c.env, row);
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

  // Igual con la plantilla del saludo, si el tendero ya lo encendió.
  if (row && row.comeback_enabled === 1 && row.comeback_template_status !== 'APPROVED') {
    try {
      const token = await connectionToken(c.env, row);
      const status = await getTemplateStatus(row.waba_id, token, COMEBACK_TEMPLATE);
      if (status && status !== row.comeback_template_status) {
        await c.env.DB
          .prepare(`UPDATE whatsapp_connections SET comeback_template_status = ?, updated_at = datetime('now') WHERE user_profile_id = ?`)
          .bind(status, tenantId)
          .run();
        row.comeback_template_status = status;
      }
    } catch (err) {
      console.error('WhatsApp: no se pudo refrescar la plantilla del saludo', err);
    }
  }

  const connection = publicConnection(row);
  if (connection?.comeback) {
    try {
      const sent = await c.env.DB
        .prepare(
          `SELECT COUNT(*) AS n FROM whatsapp_comeback_log
           WHERE tenant_id = ? AND status = 'sent' AND created_at >= datetime('now', '-30 days')`
        )
        .bind(tenantId)
        .first<{ n: number }>();
      (connection.comeback as any).sent_last_30_days = Number(sent?.n) || 0;
    } catch {
      /* sin la tabla del registro */
    }
  }

  return c.json({
    success: true,
    data: {
      available: whatsappEnabledFor(c),
      test_mode: isWhatsAppTester(c),
      connection,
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
  let phoneNumberId = String(body.phone_number_id || '').trim();
  const coexistence = body.coexistence === true;
  // Con WhatsApp Business ya en uso, Meta puede mandar solo la cuenta: el número se busca abajo.
  const phoneMissing = coexistence && !phoneNumberId;
  if (!code || !ID_RE.test(wabaId) || (!phoneMissing && !ID_RE.test(phoneNumberId))) {
    return c.json({ success: false, error: 'Faltan datos de la conexión con WhatsApp. Intenta de nuevo.' }, 400);
  }

  let token: string;
  try {
    token = await exchangeCodeForToken(code, c.env.META_APP_ID, c.env.META_APP_SECRET);
  } catch (err) {
    console.error('WhatsApp: fallo el intercambio del code', err);
    return c.json({ success: false, error: `Meta no aceptó la conexión: ${errorMessage(err)}` }, 502);
  }

  if (phoneMissing) {
    const found = await findPhoneNumberId(wabaId, token).catch((err) => {
      console.error('WhatsApp: no se pudo buscar el número de la cuenta', err);
      return null;
    });
    if (!found) {
      return c.json({ success: false, error: 'No pudimos identificar tu número de WhatsApp. Intenta conectar de nuevo.' }, 502);
    }
    phoneNumberId = found;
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

/**
 * Conexión de prueba (solo superadmin y tiendas de WHATSAPP_BETA_TENANTS):
 * usa el número de prueba de Meta y el token de WHATSAPP_SYSTEM_TOKEN, sin
 * Embedded Signup. Sirve para grabar la revisión de la app mientras Meta no
 * aprueba la coexistencia. El token nunca viaja desde el navegador.
 */
app.post('/connect-test', async (c) => {
  const tenant = c.get('tenant');
  if (!isWhatsAppTester(c)) {
    return c.json({ success: false, error: 'No autorizado' }, 403);
  }
  if (!c.env.WHATSAPP_TOKEN_KEY) {
    return c.json({ success: false, error: 'Falta WHATSAPP_TOKEN_KEY en el Worker' }, 503);
  }
  // Solo el número de prueba configurado en el Worker (el token es el del negocio de neurai).
  const wabaId = String(c.env.WHATSAPP_TEST_WABA_ID || '').trim();
  const phoneNumberId = String(c.env.WHATSAPP_TEST_PHONE_ID || '').trim();
  if (!ID_RE.test(wabaId) || !ID_RE.test(phoneNumberId)) {
    return c.json({ success: false, error: 'Falta el número de prueba (WHATSAPP_TEST_WABA_ID / WHATSAPP_TEST_PHONE_ID)' }, 400);
  }
  let token: string;
  try {
    // Token largo guardado (si sigue vigente) o, si no, WHATSAPP_SYSTEM_TOKEN.
    token = await connectionToken(c.env, { waba_id: wabaId, access_token_enc: '' });
  } catch {
    return c.json({ success: false, error: 'Falta WHATSAPP_SYSTEM_TOKEN en el Worker' }, 503);
  }

  // Primero se valida el token con los datos del número: si Meta lo rechaza
  // (vencido, sin permisos) no se guarda una conexión rota.
  let info: { display_phone_number?: string; verified_name?: string } = {};
  try {
    info = await getPhoneNumberInfo(phoneNumberId, token);
  } catch (err) {
    return c.json(
      { success: false, error: `Meta rechazó el token de prueba (genera uno nuevo y guárdalo en WHATSAPP_SYSTEM_TOKEN): ${errorMessage(err)}` },
      502
    );
  }
  const warnings: string[] = [];
  try {
    await subscribeAppToWaba(wabaId, token);
  } catch (err) {
    warnings.push(`suscripción: ${errorMessage(err)}`);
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
       VALUES (?, ?, ?, ?, ?, ?, NULL, 0, ?, 1, ?, datetime('now'), datetime('now'))
       ON CONFLICT(user_profile_id) DO UPDATE SET
         waba_id = excluded.waba_id,
         phone_number_id = excluded.phone_number_id,
         display_phone_number = excluded.display_phone_number,
         verified_name = excluded.verified_name,
         access_token_enc = excluded.access_token_enc,
         coexistence = 0,
         template_status = excluded.template_status,
         enabled = 1,
         last_error = excluded.last_error,
         connected_at = datetime('now'),
         updated_at = datetime('now')`
    )
    .bind(
      tenant.id,
      wabaId,
      phoneNumberId,
      info.display_phone_number || null,
      info.verified_name || null,
      tokenEnc,
      templateStatus,
      warnings.length ? warnings.join(' | ') : null
    )
    .run();

  const row = await c.env.DB
    .prepare('SELECT * FROM whatsapp_connections WHERE user_profile_id = ?')
    .bind(tenant.id)
    .first();
  return c.json({ success: true, data: publicConnection(row), warnings });
});

/**
 * Envía YA el recordatorio de fiado a un cliente (solo superadmin y tiendas de
 * WHATSAPP_BETA_TENANTS), para probar y grabar la revisión de Meta sin esperar
 * al cron de la mañana. Exige el permiso del cliente igual que el envío normal.
 */
app.post('/send-test', async (c) => {
  const tenant = c.get('tenant');
  if (!isWhatsAppTester(c)) {
    return c.json({ success: false, error: 'No autorizado' }, 403);
  }
  const body = await c.req.json<{ customer_id?: string }>().catch(() => ({} as any));
  const customerId = String(body.customer_id || '').trim();
  if (!customerId) return c.json({ success: false, error: 'Falta customer_id' }, 400);

  const conn: any = await c.env.DB
    .prepare('SELECT * FROM whatsapp_connections WHERE user_profile_id = ? AND enabled = 1')
    .bind(tenant.id)
    .first();
  if (!conn) return c.json({ success: false, error: 'No hay WhatsApp conectado' }, 404);
  if (conn.template_status !== 'APPROVED') {
    try {
      const fresh = await getReminderTemplateStatus(conn.waba_id, await connectionToken(c.env, conn));
      if (fresh && fresh !== conn.template_status) {
        await c.env.DB
          .prepare(`UPDATE whatsapp_connections SET template_status = ?, updated_at = datetime('now') WHERE user_profile_id = ?`)
          .bind(fresh, tenant.id)
          .run();
        conn.template_status = fresh;
      }
    } catch (err) {
      return c.json({ success: false, error: `No se pudo consultar la plantilla en Meta: ${errorMessage(err)}` }, 502);
    }
  }
  if (conn.template_status !== 'APPROVED') {
    return c.json({ success: false, error: `La plantilla aún no está aprobada (${conn.template_status || 'sin estado'})` }, 409);
  }

  const customer: any = await c.env.DB
    .prepare('SELECT id, name, phone, current_debt, whatsapp_opt_in FROM customers WHERE id = ? AND tenant_id = ?')
    .bind(customerId, tenant.id)
    .first();
  if (!customer) return c.json({ success: false, error: 'Cliente no encontrado' }, 404);
  if (customer.whatsapp_opt_in !== 1) {
    return c.json({ success: false, error: 'El cliente no ha aceptado recibir recordatorios por WhatsApp' }, 400);
  }
  const to = normalizeWhatsAppPhone(customer.phone);
  if (!to) return c.json({ success: false, error: 'El cliente no tiene un celular válido' }, 400);
  const debt = Number(customer.current_debt) || 0;
  if (debt <= 0) return c.json({ success: false, error: 'El cliente no tiene deuda' }, 400);

  const profile: any = await c.env.DB
    .prepare('SELECT store_name FROM user_profiles WHERE id = ?')
    .bind(tenant.id)
    .first();

  try {
    const token = await connectionToken(c.env, conn);
    const messageId = await sendReminderTemplate(
      conn.phone_number_id,
      token,
      to,
      buildReminderParams({ customerName: customer.name, storeName: profile?.store_name || '', debt, days: 0 })
    );
    return c.json({ success: true, data: { message_id: messageId, to } });
  } catch (err) {
    return c.json({ success: false, error: `Meta rechazó el envío: ${errorMessage(err)}` }, 502);
  }
});

/**
 * Cambia el WHATSAPP_SYSTEM_TOKEN corto (~1 h) por uno de ~60 días y lo guarda
 * cifrado en app_secrets (solo superadmin y tiendas de prueba). El token nunca
 * sale del Worker.
 */
app.post('/extend-test-token', async (c) => {
  if (!isWhatsAppTester(c)) {
    return c.json({ success: false, error: 'No autorizado' }, 403);
  }
  const short = c.env.WHATSAPP_SYSTEM_TOKEN;
  if (!short) return c.json({ success: false, error: 'Falta WHATSAPP_SYSTEM_TOKEN en el Worker' }, 503);
  try {
    const result = await storeLongLivedTestToken(c.env, short, c.env.META_APP_ID, c.env.META_APP_SECRET);
    return c.json({ success: true, data: result });
  } catch (err) {
    return c.json({ success: false, error: `Meta no cambió el token: ${errorMessage(err)}` }, 502);
  }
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

/**
 * Saludo "te extrañamos" a los clientes que dejaron de venir. Al encenderlo se
 * crea la plantilla en la cuenta del tendero (Meta la revisa; mientras tanto no
 * se envía nada).
 */
app.patch('/comeback', async (c) => {
  const tenantId = c.get('tenant').id;
  const body = await c.req.json<{ enabled?: unknown; days?: unknown; note?: unknown }>().catch(() => ({} as any));

  const conn: any = await c.env.DB
    .prepare('SELECT * FROM whatsapp_connections WHERE user_profile_id = ?')
    .bind(tenantId)
    .first();
  if (!conn) return c.json({ success: false, error: 'No hay WhatsApp conectado' }, 404);
  if (conn.comeback_enabled === undefined) {
    return c.json({ success: false, error: 'Falta actualizar la base de datos (migración 051)' }, 503);
  }

  const sets: string[] = [];
  const values: unknown[] = [];

  if (body.days !== undefined) {
    const days = cleanComebackDays(body.days);
    if (days === null) {
      return c.json({ success: false, error: `Los días deben estar entre ${MIN_COMEBACK_DAYS} y ${MAX_COMEBACK_DAYS}` }, 400);
    }
    sets.push('comeback_days = ?');
    values.push(days);
  }
  if (body.note !== undefined) {
    const note = cleanComebackNote(body.note);
    if (note === undefined) {
      return c.json({ success: false, error: `La frase puede tener hasta ${MAX_COMEBACK_NOTE} letras` }, 400);
    }
    sets.push('comeback_note = ?');
    values.push(note);
  }
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') return c.json({ success: false, error: '"enabled" debe ser sí o no' }, 400);
    sets.push('comeback_enabled = ?');
    values.push(body.enabled ? 1 : 0);

    if (body.enabled && conn.comeback_template_status !== 'APPROVED') {
      try {
        const token = await connectionToken(c.env, conn);
        const status = await ensureTemplate(conn.waba_id, token, COMEBACK_TEMPLATE);
        sets.push('comeback_template_status = ?');
        values.push(status);
      } catch (err) {
        return c.json({ success: false, error: `WhatsApp no recibió el mensaje para revisarlo: ${errorMessage(err)}` }, 502);
      }
    }
  }
  if (sets.length === 0) return c.json({ success: false, error: 'No hay cambios' }, 400);

  await c.env.DB
    .prepare(`UPDATE whatsapp_connections SET ${sets.join(', ')}, updated_at = datetime('now') WHERE user_profile_id = ?`)
    .bind(...values, tenantId)
    .run();
  const row = await c.env.DB
    .prepare(
      'SELECT * FROM whatsapp_connections WHERE user_profile_id = ?'
    )
    .bind(tenantId)
    .first<any>();
  if (row) row.store_name = await storeNameOf(c.env.DB, tenantId);
  return c.json({ success: true, data: publicComeback(row) });
});

/** Saludos de los últimos 60 días (para marcar en la lista de clientes que dejaron de venir). */
app.get('/comeback/recent', async (c) => {
  const tenantId = c.get('tenant').id;
  try {
    const { results } = await c.env.DB
      .prepare(
        `SELECT customer_id, sent_on, status FROM whatsapp_comeback_log
         WHERE tenant_id = ? AND sent_on >= ?
         ORDER BY sent_on DESC`
      )
      .bind(tenantId, colombiaDate(new Date(Date.now() - 60 * 24 * 60 * 60 * 1000)))
      .all();
    return c.json({ success: true, data: results || [] });
  } catch {
    return c.json({ success: true, data: [] });
  }
});

/**
 * Envía YA el saludo a un cliente (solo superadmin y tiendas de prueba), para
 * probarlo sin esperar al cron. Exige el permiso del cliente igual que el envío normal.
 */
app.post('/comeback/send-test', async (c) => {
  const tenant = c.get('tenant');
  if (!isWhatsAppTester(c)) return c.json({ success: false, error: 'No autorizado' }, 403);
  const body = await c.req.json<{ customer_id?: string }>().catch(() => ({} as any));
  const customerId = String(body.customer_id || '').trim();
  if (!customerId) return c.json({ success: false, error: 'Falta customer_id' }, 400);

  const conn: any = await c.env.DB
    .prepare('SELECT * FROM whatsapp_connections WHERE user_profile_id = ?')
    .bind(tenant.id)
    .first();
  if (!conn) return c.json({ success: false, error: 'No hay WhatsApp conectado' }, 404);

  let token: string;
  try {
    token = await connectionToken(c.env, conn);
    if (conn.comeback_template_status !== 'APPROVED') {
      const fresh = await getTemplateStatus(conn.waba_id, token, COMEBACK_TEMPLATE);
      if (fresh !== 'APPROVED') {
        return c.json({ success: false, error: `El saludo aún no está aprobado (${fresh || 'sin crear: enciéndelo primero'})` }, 409);
      }
    }
  } catch (err) {
    return c.json({ success: false, error: `No se pudo consultar la plantilla en Meta: ${errorMessage(err)}` }, 502);
  }

  const customer: any = await c.env.DB
    .prepare('SELECT * FROM customers WHERE id = ? AND tenant_id = ?')
    .bind(customerId, tenant.id)
    .first();
  if (!customer) return c.json({ success: false, error: 'Cliente no encontrado' }, 404);
  if (customer.whatsapp_promo_opt_in !== 1) {
    return c.json({ success: false, error: 'El cliente no ha aceptado recibir saludos por WhatsApp' }, 400);
  }
  const to = normalizeWhatsAppPhone(customer.phone);
  if (!to) return c.json({ success: false, error: 'El cliente no tiene un celular válido' }, 400);
  const storeName = (await storeNameOf(c.env.DB, tenant.id)) || '';

  try {
    const messageId = await sendTemplate(
      conn.phone_number_id,
      token,
      to,
      COMEBACK_TEMPLATE,
      buildComebackParams({ customerName: customer.name, storeName, note: conn.comeback_note })
    );
    return c.json({ success: true, data: { message_id: messageId, to } });
  } catch (err) {
    return c.json({ success: false, error: `Meta rechazó el envío: ${errorMessage(err)}` }, 502);
  }
});

async function ownerAlerts(c: any) {
  const row = await c.env.DB
    .prepare('SELECT phone, enabled, last_error FROM owner_whatsapp_alerts WHERE user_profile_id = ?')
    .bind(c.get('tenant').id)
    .first();
  return {
    available: ownerAlertsAvailable(c.env),
    phone: row?.phone ?? null,
    enabled: row?.enabled === 1,
    last_error: row?.last_error ?? null,
  };
}

app.get('/owner-alerts', async (c) => c.json({ success: true, data: await ownerAlerts(c) }));

app.put('/owner-alerts', async (c) => {
  const body = await c.req.json<{ phone?: unknown; enabled?: unknown }>().catch(() => ({} as any));
  const enabled = body.enabled === true;
  const phone = normalizeWhatsAppPhone(String(body.phone ?? ''));
  if (enabled && !phone) {
    return c.json({ success: false, error: 'Escribe un celular válido, por ejemplo 3001234567' }, 400);
  }
  if (enabled) {
    await c.env.DB
      .prepare(
        `INSERT INTO owner_whatsapp_alerts (user_profile_id, phone, enabled) VALUES (?, ?, 1)
         ON CONFLICT(user_profile_id) DO UPDATE SET
           phone = excluded.phone, enabled = 1, last_error = NULL, updated_at = datetime('now')`
      )
      .bind(c.get('tenant').id, phone)
      .run();
  } else {
    await c.env.DB
      .prepare(`UPDATE owner_whatsapp_alerts SET enabled = 0, updated_at = datetime('now') WHERE user_profile_id = ?`)
      .bind(c.get('tenant').id)
      .run();
  }
  return c.json({ success: true, data: await ownerAlerts(c) });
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
