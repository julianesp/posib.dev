/**
 * Respaldo diario de ventas a Google Drive: lógica del cron y de los avisos.
 *
 * El Worker no genera el Excel ni habla con Google (ExcelJS y OAuth viven en
 * Next.js): le pide a posib.dev que lo haga (POST /api/backup/run) y aquí solo
 * se decide a quién respaldar, se reintenta lo que faltó y se avisa.
 *
 *   - Cada hora: respalda HOY a las tiendas cuya hora elegida es la actual.
 *   - 7 AM Colombia: reintenta los días que no quedaron guardados (hasta 30
 *     días atrás, 10 por tienda en cada mañana) y avisa al superadmin si el
 *     sistema falló.
 *   - 8 AM Colombia: avisa al tendero por Telegram y correo si su Drive está
 *     lleno, casi lleno o si Google le quitó el permiso a posib.
 */

import type { Env } from '../types';
import { sendEmail } from './email';
import { escapeTelegramHtml, getTenantChatIds, notifySuperadmins, sendToChats } from './telegram';

export type DriveAlertCode = 'storage_full' | 'storage_low' | 'reconnect';
export type DriveErrorCode = 'storage_full' | 'reconnect' | 'system';

/** Si quedan menos de esto libres en el Drive, se avisa antes de que se llene. */
export const STORAGE_LOW_BYTES = 100 * 1024 * 1024;
/** Días hacia atrás que se revisan para volver a subir copias que faltan. */
export const BACKFILL_DAYS = 30;
/** Copias atrasadas que se suben por tienda en cada mañana. */
export const BACKFILL_PER_STORE = 10;
/** Cada cuánto se repite el aviso por Telegram/correo mientras siga el problema. */
export const ALERT_REPEAT_MS = 2 * 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const COLOMBIA_OFFSET_MS = 5 * 60 * 60 * 1000;

/** Página de Google que muestra qué ocupa espacio en el Drive. */
export const DRIVE_STORAGE_URL = 'https://drive.google.com/drive/quota';
const CONFIG_URL = 'https://posib.dev/dashboard/config#google-drive';

/** Fecha YYYY-MM-DD en Colombia (UTC-5) del instante dado. */
export function colombiaDate(ms: number): string {
  return new Date(ms - COLOMBIA_OFFSET_MS).toISOString().split('T')[0];
}

/** Hora (0-23) en Colombia del instante dado. */
export function colombiaHour(ms: number): number {
  return new Date(ms - COLOMBIA_OFFSET_MS).getUTCHours();
}

/**
 * Qué aviso le queda al tendero después de una copia.
 *
 * - Fallo por Drive lleno o permiso perdido: ese es el aviso.
 * - Fallo del sistema: no es culpa del tendero, se deja el aviso que tenía.
 * - Copia guardada: si se sabe el espacio y queda poco, "casi lleno"; si no,
 *   se quita el aviso (subir funcionó, así que ni está lleno ni sin permiso).
 */
export function nextAlert(params: {
  current: DriveAlertCode | null;
  status: 'uploaded' | 'failed';
  errorCode?: DriveErrorCode | null;
  storage?: { limit: number | null; usage: number } | null;
}): DriveAlertCode | null {
  const { current, status, errorCode, storage } = params;
  if (status === 'failed') {
    if (errorCode === 'storage_full' || errorCode === 'reconnect') return errorCode;
    return current;
  }
  if (storage) {
    // limit null = la cuenta no tiene tope de espacio.
    if (storage.limit === null || storage.limit <= 0) return null;
    return storage.limit - storage.usage < STORAGE_LOW_BYTES ? 'storage_low' : null;
  }
  // No se supo el espacio: se mantiene "casi lleno" si ya estaba.
  return current === 'storage_low' ? 'storage_low' : null;
}

function formatMb(bytes: number): string {
  return `${Math.max(0, Math.round(bytes / (1024 * 1024)))} MB`;
}

interface AlertStore {
  user_profile_id: string;
  alert_code: DriveAlertCode;
  storage_limit_bytes: number | null;
  storage_usage_bytes: number | null;
  store_name: string | null;
  email: string | null;
  telegram_chat_id: string | null;
  telegram_enabled: number | null;
}

/** Texto del aviso al tendero (Telegram en HTML y correo). */
export function buildAlertMessage(store: AlertStore): { subject: string; telegram: string; html: string } {
  const name = store.store_name || 'tu tienda';
  const free =
    store.storage_limit_bytes !== null && store.storage_usage_bytes !== null
      ? store.storage_limit_bytes - store.storage_usage_bytes
      : null;

  let subject: string;
  let lines: string[];
  let link: { url: string; label: string };

  if (store.alert_code === 'storage_full') {
    subject = 'Tu Google Drive está lleno: la copia de tus ventas no se guardó';
    lines = [
      `La copia diaria de las ventas de ${name} no se pudo guardar porque tu Google Drive no tiene espacio.`,
      'Libera espacio en tu Drive (borra archivos grandes o vacía la papelera). posib vuelve a guardar sola las copias que faltan a la mañana siguiente.',
    ];
    link = { url: DRIVE_STORAGE_URL, label: 'Ver qué ocupa espacio en tu Drive' };
  } else if (store.alert_code === 'storage_low') {
    subject = 'A tu Google Drive le queda poco espacio';
    lines = [
      `A tu Google Drive le quedan ${free !== null ? formatMb(free) : 'pocos MB'} libres.`,
      `Libera espacio para que las copias diarias de las ventas de ${name} sigan guardándose.`,
    ];
    link = { url: DRIVE_STORAGE_URL, label: 'Ver qué ocupa espacio en tu Drive' };
  } else {
    subject = 'Vuelve a conectar Google Drive para guardar la copia de tus ventas';
    lines = [
      `Google Drive dejó de darle permiso a posib, así que la copia diaria de las ventas de ${name} no se está guardando.`,
      'Entra a Configuración, busca "Copia de seguridad en Google Drive" y toca "Volver a conectar".',
    ];
    link = { url: CONFIG_URL, label: 'Abrir Configuración' };
  }

  const telegram = [
    `<b>${escapeTelegramHtml(subject)}</b>`,
    ...lines.map(escapeTelegramHtml),
    `${escapeTelegramHtml(link.label)}: ${link.url}`,
  ].join('\n\n');

  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2937;max-width:520px">
  <h2 style="font-size:18px;margin:0 0 12px">${esc(subject)}</h2>
  ${lines.map((l) => `<p style="margin:0 0 12px">${esc(l)}</p>`).join('\n  ')}
  <p style="margin:20px 0"><a href="${link.url}" style="background:#0f766e;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;display:inline-block">${esc(link.label)}</a></p>
  <p style="margin:0;color:#6b7280;font-size:13px">Este aviso lo envía posib.dev porque activaste la copia de seguridad en Google Drive.</p>
</div>`;

  return { subject, telegram, html };
}

/**
 * Avisa por Telegram y correo a los tenderos con un problema en su respaldo.
 * Drive lleno o sin permiso: se repite cada 2 días mientras siga. Casi lleno:
 * una vez. Se marca alert_notified_at aunque no tenga Telegram ni correo, para
 * no reintentar cada hora.
 */
export async function notifyDriveBackupAlerts(env: Env, nowMs = Date.now()) {
  const repeatBefore = new Date(nowMs - ALERT_REPEAT_MS).toISOString();
  const rows = await env.DB.prepare(
    `SELECT s.user_profile_id, s.alert_code, s.storage_limit_bytes, s.storage_usage_bytes,
            up.store_name, up.email, up.telegram_chat_id, up.telegram_enabled
     FROM drive_backup_settings s
     JOIN user_profiles up ON up.id = s.user_profile_id
     WHERE s.enabled = 1
       AND s.google_refresh_token IS NOT NULL
       AND s.alert_code IS NOT NULL
       AND (
         s.alert_notified_at IS NULL
         OR (s.alert_code IN ('storage_full', 'reconnect') AND s.alert_notified_at < ?)
       )`
  )
    .bind(repeatBefore)
    .all<AlertStore>();

  let telegramSent = 0;
  let emailsSent = 0;
  const stores = rows.results || [];

  for (const store of stores) {
    try {
      const msg = buildAlertMessage(store);

      if (env.TELEGRAM_BOT_TOKEN && store.telegram_chat_id && store.telegram_enabled === 1) {
        const chatIds = await getTenantChatIds(env.DB, store.user_profile_id, store.telegram_chat_id);
        telegramSent += await sendToChats(chatIds, msg.telegram, env.TELEGRAM_BOT_TOKEN);
      }

      if (store.email) {
        const result = await sendEmail(
          {
            to: store.email,
            from: 'noreply@posib.dev',
            fromName: 'posib.dev',
            subject: msg.subject,
            html: msg.html,
          },
          env.RESEND_API_KEY
        );
        if (result.success) emailsSent++;
      }
    } catch (error) {
      console.error(`[backup] error avisando a ${store.user_profile_id}:`, error);
    }

    await env.DB.prepare(
      `UPDATE drive_backup_settings SET alert_notified_at = ? WHERE user_profile_id = ?`
    )
      .bind(new Date(nowMs).toISOString(), store.user_profile_id)
      .run();
  }

  return { stores: stores.length, telegramSent, emailsSent };
}

/** Llama a las rutas internas /api/backup-internal del propio Worker. */
export type InternalCall = (
  path: string,
  init?: { method?: string; body?: unknown }
) => Promise<{ success: boolean; data?: any[]; error?: string }>;

/**
 * Pide a posib.dev la copia de un día. Si posib.dev no la registró (no
 * respondió, rechazó la clave, se cayó), el fallo se registra aquí como error
 * del sistema: así se reintenta y el superadmin se entera.
 */
export async function triggerBackupRun(
  env: Env,
  internal: InternalCall,
  userProfileId: string,
  date: string
): Promise<{ ok: boolean; error?: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env.CRON_SECRET) headers['X-Cron-Secret'] = env.CRON_SECRET;

  const url = `${env.APP_URL}/api/backup/run`;
  const init = {
    method: 'POST',
    headers,
    body: JSON.stringify({ user_profile_id: userProfileId, date }),
  };

  let status = 0;
  let json: { success?: boolean; recorded?: boolean; error?: string } = {};
  let error: string | undefined;
  try {
    // Con el service binding (APP) la llamada va directo al Worker de posib.dev,
    // sin pasar por internet ni por la protección contra bots del dominio.
    const res = env.APP ? await env.APP.fetch(url, init) : await fetch(url, init);
    status = res.status;
    const text = await res.text();
    try {
      json = JSON.parse(text);
    } catch {
      json = {};
      if (!res.ok) error = `posib.dev respondió HTTP ${status}: ${text.slice(0, 200)}`;
    }
    if (res.ok && json.success) return { ok: true };
    error = error || json.error || `posib.dev respondió HTTP ${status}`;
  } catch (err) {
    error = `No se pudo llamar a posib.dev: ${err instanceof Error ? err.message : String(err)}`;
  }

  console.error(`[backup] run ${userProfileId} ${date} falló:`, error);
  // 404 = la tienda desconectó Google entre medio: nada que registrar.
  if (!json.recorded && status !== 404) {
    await internal('/record', {
      method: 'POST',
      body: {
        user_profile_id: userProfileId,
        backup_date: date,
        status: 'failed',
        error_code: 'system',
        error: error?.slice(0, 500),
      },
    }).catch((recErr) => console.error('[backup] no se pudo registrar el fallo:', recErr));
  }
  return { ok: false, error };
}

/**
 * Cron del respaldo (cada hora). Ver el comentario del archivo.
 */
export async function runDriveBackups(env: Env, internal: InternalCall, nowMs = Date.now()) {
  if (!env.APP_URL) {
    console.log('[backup] APP_URL no configurado; se omite el respaldo a Drive');
    return;
  }

  const hour = colombiaHour(nowMs);
  const today = colombiaDate(nowMs);

  // Fase 1 - copia de hoy para las tiendas cuya hora elegida es la actual.
  const hourStr = hour.toString().padStart(2, '0');
  const due = await internal(`/due?hour=${hourStr}`);
  for (const row of due.data || []) {
    await triggerBackupRun(env, internal, row.user_profile_id, today);
  }

  // Fase 2 - 7 AM: volver a subir los días que faltan (ayer y atrasados).
  if (hour === 7) {
    const missing = new Map<string, string[]>();
    for (let d = 1; d <= BACKFILL_DAYS; d++) {
      const date = colombiaDate(nowMs - d * DAY_MS);
      const pending = await internal(`/pending-yesterday?date=${date}`);
      for (const row of pending.data || []) {
        const list = missing.get(row.user_profile_id) || [];
        if (list.length < BACKFILL_PER_STORE) list.push(date);
        missing.set(row.user_profile_id, list);
      }
    }

    const failures: Array<{ id: string; date: string; error?: string }> = [];
    for (const [userProfileId, dates] of missing) {
      for (const date of dates) {
        console.log(`[backup] reintento de ${userProfileId} para ${date}`);
        const result = await triggerBackupRun(env, internal, userProfileId, date);
        if (!result.ok) failures.push({ id: userProfileId, date, error: result.error });
      }
    }

    // Avisar al superadmin una vez al día si quedaron copias sin guardar por
    // fallas del sistema (no por Drive lleno ni permiso, que ve el tendero).
    const systemFailures = await internal(
      `/system-failures?since=${encodeURIComponent(new Date(nowMs - DAY_MS).toISOString())}`
    );
    const rows = systemFailures.data || [];
    if (rows.length > 0) {
      const stores = new Set(rows.map((r: any) => r.user_profile_id)).size;
      const lastError = String(rows[0].last_error || 'sin detalle').slice(0, 300);
      await notifySuperadmins(
        env.DB,
        [
          '<b>Respaldo a Google Drive con fallas</b>',
          `${stores} tienda(s) tienen copias sin guardar por un error del sistema (${rows.length} día(s)).`,
          `Último error: ${escapeTelegramHtml(lastError)}`,
        ].join('\n'),
        env.TELEGRAM_BOT_TOKEN
      );
    }
    console.log(`[backup] reintentos: ${failures.length} fallaron`);
  }

  // Fase 3 - 8 AM: avisos al tendero (Drive lleno, casi lleno, sin permiso).
  if (hour === 8) {
    const result = await notifyDriveBackupAlerts(env, nowMs);
    console.log('[backup] avisos al tendero:', JSON.stringify(result));
  }
}
