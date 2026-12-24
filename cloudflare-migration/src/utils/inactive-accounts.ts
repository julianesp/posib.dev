/**
 * Limpieza de cuentas inactivas.
 *
 * Una vez al día (cron, 10 AM Colombia):
 *   1. Cuentas avisadas hace 3 días: si siguen sin entrar ni vender desde el
 *      aviso, se eliminan por completo (todas sus tablas en D1, el tenant, la
 *      caché KV y el usuario de Clerk). Si volvieron, quedan como 'kept'.
 *   2. Cuentas nuevas por avisar: de prueba o vencidas (NUNCA las que pagan ni
 *      superadmins), creadas hace 30+ días y con 30+ días sin iniciar sesión
 *      (Clerk) ni registrar ventas. Reciben un correo con un enlace para
 *      eliminarla ellas mismas o conservarla; entrar a posib también la conserva.
 *
 * Solo se borra a quien de verdad recibió el correo (el aviso se guarda después
 * de que Resend acepta el envío). Cada aviso y cada borrado llegan por Telegram
 * al superadmin. Apagado: INACTIVE_CLEANUP distinto de "1" en wrangler.toml.
 */
import type { Env } from '../types';
import { sendEmail } from './email';
import { escapeTelegramHtml, notifySuperadmins } from './telegram';

export const INACTIVE_DAYS = 30;
export const GRACE_DAYS = 3;
/** Tope de correos por día (Resend gratis: 100/día, compartidos con otros envíos). */
const MAX_NOTICES_PER_RUN = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const ELIGIBLE_STATUSES = ['trial', 'expired'];

/** Tablas que no se recorren al borrar (las de sistema y las que se tratan aparte). */
const SKIP_TABLES = new Set(['user_profiles', 'inactive_account_notices', 'd1_migrations', 'sqlite_sequence']);

export interface ProfileRow {
  id: string;
  clerk_user_id: string;
  email: string;
  full_name?: string | null;
  store_name?: string | null;
  subscription_status: string;
  is_superadmin?: number | null;
  created_at: string;
}

interface NoticeRow {
  id: string;
  user_profile_id: string;
  clerk_user_id: string;
  email: string;
  store_name: string | null;
  notified_at: string;
  delete_after: string;
  status: string;
}

/** Fechas de D1: ISO ("2026-12-01T10:00:00.000Z") o datetime('now') ("2026-12-01 10:00:00", UTC). */
export function toMs(value: string | number | null | undefined): number {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return value;
  const s = value.includes('T') ? value : value.replace(' ', 'T');
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`);
  return Number.isFinite(ms) ? ms : 0;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const hashToken = sha256Hex;

function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- Clerk

type ClerkActivity = { found: boolean; lastActiveMs: number } | null;

/**
 * Última vez que la persona usó posib según Clerk. null = no se pudo saber
 * (error de red o de la API): en ese caso NO se avisa ni se borra.
 */
async function clerkActivity(env: Env, clerkUserId: string): Promise<ClerkActivity> {
  if (!env.CLERK_SECRET_KEY) return null;
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
    });
    if (res.status === 404) return { found: false, lastActiveMs: 0 };
    if (!res.ok) return null;
    const user = (await res.json()) as {
      last_active_at?: number | null;
      last_sign_in_at?: number | null;
      created_at?: number | null;
    };
    return {
      found: true,
      lastActiveMs: Math.max(user.last_active_at || 0, user.last_sign_in_at || 0, user.created_at || 0),
    };
  } catch {
    return null;
  }
}

async function deleteClerkUser(env: Env, clerkUserId: string): Promise<boolean> {
  if (!env.CLERK_SECRET_KEY) return false;
  try {
    const res = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(clerkUserId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${env.CLERK_SECRET_KEY}` },
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- Actividad

/**
 * Última actividad de la cuenta: inicio de sesión en Clerk, última venta de la
 * tienda o último ingreso de un empleado. null si Clerk no respondió.
 */
export async function lastActivityMs(env: Env, profile: ProfileRow): Promise<number | null> {
  const clerk = await clerkActivity(env, profile.clerk_user_id);
  if (!clerk) return null;
  const row = await env.DB.prepare(
    `SELECT
       (SELECT MAX(created_at) FROM sales WHERE tenant_id = ?1) AS last_sale,
       (SELECT MAX(last_login_at) FROM team_members WHERE tenant_id = ?1) AS last_team_login`
  )
    .bind(profile.id)
    .first<{ last_sale: string | null; last_team_login: string | null }>();
  return Math.max(clerk.lastActiveMs, toMs(row?.last_sale), toMs(row?.last_team_login));
}

/** ¿Su usuario de Clerk trabaja como empleado en OTRA tienda? Entonces no se toca. */
async function worksInAnotherStore(env: Env, profile: ProfileRow): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT 1 AS x FROM team_members
     WHERE clerk_user_id = ? AND tenant_id != ? AND status = 'active' AND invitation_status = 'accepted'
     LIMIT 1`
  )
    .bind(profile.clerk_user_id, profile.id)
    .first();
  return !!row;
}

function isProtected(profile: ProfileRow): boolean {
  return !!profile.is_superadmin || !ELIGIBLE_STATUSES.includes(profile.subscription_status);
}

// ---------------------------------------------------------------- Borrado

export interface DeletionResult {
  rowsDeleted: Record<string, number>;
  payments: Array<{ id: string; amount: number; reference: string | null; created_at: string }>;
  clerkDeleted: boolean;
}

/**
 * Elimina la cuenta y TODOS sus datos: cada tabla con tenant_id o
 * user_profile_id (se descubren al vuelo, así una tabla nueva no queda
 * huérfana), el perfil, el tenant de TENANTS_DB, la caché KV y el usuario de Clerk.
 */
export async function deleteAccountCompletely(env: Env, profile: ProfileRow): Promise<DeletionResult> {
  const db = env.DB;

  // Pagos que hizo a posib: se guardan en el registro antes de que se borren en cascada.
  const { results: payments } = await db
    .prepare(
      `SELECT id, amount, reference, created_at FROM payment_transactions
       WHERE user_profile_id = ? AND status = 'APPROVED' ORDER BY created_at`
    )
    .bind(profile.id)
    .all<{ id: string; amount: number; reference: string | null; created_at: string }>();

  const { results: tables } = await db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf%' ESCAPE '\\'`)
    .all<{ name: string }>();

  const deletes: Array<{ table: string; sql: string; binds: string[] }> = [];
  for (const { name } of tables || []) {
    if (SKIP_TABLES.has(name) || !/^[A-Za-z0-9_]+$/.test(name)) continue;
    const { results: cols } = await db.prepare(`PRAGMA table_info("${name}")`).all<{ name: string }>();
    const colNames = new Set((cols || []).map((c) => c.name));
    const where: string[] = [];
    if (colNames.has('tenant_id')) where.push('tenant_id = ?');
    if (colNames.has('user_profile_id')) where.push('user_profile_id = ?');
    if (where.length === 0) continue;
    deletes.push({
      table: name,
      sql: `DELETE FROM "${name}" WHERE ${where.join(' OR ')}`,
      binds: where.map(() => profile.id),
    });
  }

  // Conteo para el registro (y para el aviso por Telegram).
  const rowsDeleted: Record<string, number> = {};
  for (const d of deletes) {
    const row = await db
      .prepare(d.sql.replace(/^DELETE FROM/, 'SELECT COUNT(*) AS n FROM'))
      .bind(...d.binds)
      .first<{ n: number }>();
    if (row?.n) rowsDeleted[d.table] = row.n;
  }

  // Todo en un solo lote atómico; las llaves foráneas se revisan al final del lote.
  await db.batch([
    db.prepare('PRAGMA defer_foreign_keys = ON'),
    ...deletes.map((d) => db.prepare(d.sql).bind(...d.binds)),
    db.prepare('DELETE FROM user_profiles WHERE id = ?').bind(profile.id),
  ]);

  try {
    await env.TENANTS_DB?.prepare('DELETE FROM tenants WHERE clerk_user_id = ?').bind(profile.clerk_user_id).run();
    await env.TENANTS?.delete(`clerk:${profile.clerk_user_id}`);
  } catch (error) {
    console.warn('[inactive-accounts] no se pudo borrar el tenant/caché:', error);
  }

  const clerkDeleted = await deleteClerkUser(env, profile.clerk_user_id);
  return { rowsDeleted, payments: payments || [], clerkDeleted };
}

function deletionLine(profile: { email: string; store_name?: string | null }, result: DeletionResult): string {
  const r = result.rowsDeleted;
  const parts = [
    `${r.products || 0} productos`,
    `${r.sales || 0} ventas`,
    `${r.customers || 0} clientes`,
  ].join(', ');
  const store = profile.store_name ? ` (${escapeTelegramHtml(profile.store_name)})` : '';
  const clerk = result.clerkDeleted ? '' : '\n⚠️ No se pudo borrar el usuario en Clerk: bórralo a mano.';
  return `• ${escapeTelegramHtml(profile.email)}${store}: ${parts}${clerk}`;
}

async function markResolved(
  env: Env,
  noticeId: string,
  status: 'kept' | 'deleted' | 'self_deleted',
  summary?: DeletionResult
) {
  await env.DB.prepare(
    'UPDATE inactive_account_notices SET status = ?, resolved_at = ?, deleted_summary = ? WHERE id = ?'
  )
    .bind(status, new Date().toISOString(), summary ? JSON.stringify(summary) : null, noticeId)
    .run();
}

/**
 * Borrado pedido por la persona desde el enlace del correo. Devuelve false si
 * el aviso ya no está pendiente.
 */
export async function selfDeleteByNotice(env: Env, notice: NoticeRow): Promise<boolean> {
  if (notice.status !== 'pending') return false;
  const profile = await env.DB.prepare('SELECT * FROM user_profiles WHERE id = ?')
    .bind(notice.user_profile_id)
    .first<ProfileRow>();
  if (!profile || profile.clerk_user_id !== notice.clerk_user_id || isProtected(profile)) {
    await markResolved(env, notice.id, 'kept');
    return false;
  }
  const result = await deleteAccountCompletely(env, profile);
  await markResolved(env, notice.id, 'self_deleted', result);
  await notifySuperadmins(
    env.DB,
    `🗑️ <b>Cuenta eliminada por la persona</b> (desde el correo de inactividad)\n${deletionLine(profile, result)}`,
    env.TELEGRAM_BOT_TOKEN
  );
  return true;
}

// ---------------------------------------------------------------- Correo

function formatDateCo(ms: number): string {
  return new Date(ms).toLocaleDateString('es-CO', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Bogota',
  });
}

export function noticeEmail(opts: { name: string; storeName: string | null; link: string; appUrl: string; deadlineMs: number }) {
  const deadline = formatDateCo(opts.deadlineMs);
  const store = opts.storeName ? ` de <b>${escapeHtml(opts.storeName)}</b>` : '';
  const html = `<!doctype html><html lang="es"><body style="margin:0;background:#f6f3ec;font-family:Arial,Helvetica,sans-serif;color:#1f1b16">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
  <p style="font-size:22px;font-weight:bold;margin:0 0 24px">posib</p>
  <p>Hola ${escapeHtml(opts.name)},</p>
  <p>Hace más de ${INACTIVE_DAYS} días no usas tu cuenta${store} en posib.</p>
  <p>Si ya no la necesitas, puedes eliminarla tú mismo con el botón de abajo. Si no haces nada,
  <b>la eliminaremos el ${deadline}</b> junto con sus datos (productos, ventas y clientes).</p>
  <p style="margin:28px 0">
    <a href="${opts.link}" style="background:#007c80;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold;display:inline-block">Eliminar o conservar mi cuenta</a>
  </p>
  <p><b>¿Quieres conservarla?</b> Con entrar a <a href="${opts.appUrl}/sign-in" style="color:#007c80">posib.dev</a> antes de esa fecha basta.</p>
  <p style="color:#6b645a;font-size:13px;margin-top:32px">Recibes este correo porque creaste una cuenta en posib.dev.</p>
</div></body></html>`;
  const text = [
    `Hola ${opts.name},`,
    `Hace más de ${INACTIVE_DAYS} días no usas tu cuenta en posib.`,
    `Si no haces nada, la eliminaremos el ${deadline} junto con sus datos.`,
    `Eliminarla o conservarla: ${opts.link}`,
    `Para conservarla también basta con entrar a ${opts.appUrl}/sign-in antes de esa fecha.`,
  ].join('\n\n');
  return { subject: 'Tu cuenta de posib se eliminará en 3 días', html, text };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

// ---------------------------------------------------------------- Cron

export interface CleanupResult {
  notified: string[];
  deleted: string[];
  kept: string[];
  skipped: Array<{ email: string; reason: string }>;
}

export async function runInactiveAccountCleanup(env: Env, now = Date.now()): Promise<CleanupResult> {
  const result: CleanupResult = { notified: [], deleted: [], kept: [], skipped: [] };
  if (env.INACTIVE_CLEANUP !== '1') return result;
  const db = env.DB;
  const deletedLines: string[] = [];

  // 1) Avisos vencidos: borrar o conservar.
  const { results: due } = await db
    .prepare(`SELECT * FROM inactive_account_notices WHERE status = 'pending' ORDER BY delete_after`)
    .all<NoticeRow>();
  for (const notice of due || []) {
    if (toMs(notice.delete_after) > now) continue;
    const profile = await db.prepare('SELECT * FROM user_profiles WHERE id = ?')
      .bind(notice.user_profile_id)
      .first<ProfileRow>();
    if (!profile || profile.clerk_user_id !== notice.clerk_user_id) {
      await markResolved(env, notice.id, 'kept'); // ya no existe o cambió: nada que borrar
      continue;
    }
    if (isProtected(profile) || (await worksInAnotherStore(env, profile))) {
      await markResolved(env, notice.id, 'kept');
      result.kept.push(profile.email);
      continue;
    }
    const last = await lastActivityMs(env, profile);
    if (last == null) {
      result.skipped.push({ email: profile.email, reason: 'Clerk no respondió; se reintenta mañana' });
      continue;
    }
    // Margen de un minuto: el aviso se guarda segundos después de revisar la actividad.
    if (last > toMs(notice.notified_at) + 60_000) {
      await markResolved(env, notice.id, 'kept');
      result.kept.push(profile.email);
      continue;
    }
    try {
      const deletion = await deleteAccountCompletely(env, profile);
      await markResolved(env, notice.id, 'deleted', deletion);
      result.deleted.push(profile.email);
      deletedLines.push(deletionLine(profile, deletion));
    } catch (error) {
      console.error('[inactive-accounts] error borrando', profile.email, error);
      result.skipped.push({ email: profile.email, reason: 'Error al borrar; se reintenta mañana' });
    }
  }

  // 2) Cuentas nuevas por avisar.
  const cutoff = new Date(now - INACTIVE_DAYS * DAY_MS).toISOString();
  const { results: candidates } = await db
    .prepare(
      `SELECT * FROM user_profiles up
       WHERE up.subscription_status IN ('trial', 'expired')
         AND COALESCE(up.is_superadmin, 0) = 0
         AND REPLACE(up.created_at, ' ', 'T') < ?
         AND NOT EXISTS (
           SELECT 1 FROM inactive_account_notices n
           WHERE n.user_profile_id = up.id
             AND (n.status = 'pending' OR REPLACE(n.notified_at, ' ', 'T') >= ?)
         )
       ORDER BY up.created_at`
    )
    .bind(cutoff, cutoff)
    .all<ProfileRow>();

  const appUrl = (env.APP_URL || 'https://posib.dev').replace(/\/$/, '');
  const notifiedLines: string[] = [];
  for (const profile of candidates || []) {
    if (result.notified.length >= MAX_NOTICES_PER_RUN) break;
    if (!profile.email || /@placeholder\.com$/i.test(profile.email)) continue;
    if (await worksInAnotherStore(env, profile)) continue;
    const last = await lastActivityMs(env, profile);
    if (last == null) {
      result.skipped.push({ email: profile.email, reason: 'Clerk no respondió' });
      continue;
    }
    if (last > now - INACTIVE_DAYS * DAY_MS) continue;

    const token = newToken();
    const deadlineMs = now + GRACE_DAYS * DAY_MS;
    const mail = noticeEmail({
      name: profile.full_name?.trim() || 'tendero',
      storeName: profile.store_name ?? null,
      link: `${appUrl}/cuenta/eliminar?t=${token}`,
      appUrl,
      deadlineMs,
    });
    const sent = await sendEmail(
      {
        to: profile.email,
        from: 'noreply@posib.dev',
        fromName: 'posib',
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      },
      env.RESEND_API_KEY
    );
    // Sin correo entregado a Resend no hay aviso, y sin aviso nunca se borra.
    if (!sent.success) {
      result.skipped.push({ email: profile.email, reason: `Correo no enviado: ${sent.error}` });
      continue;
    }
    await db
      .prepare(
        `INSERT INTO inactive_account_notices
           (id, user_profile_id, clerk_user_id, email, store_name, token_hash, notified_at, delete_after, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
      )
      .bind(
        `ian_${crypto.randomUUID()}`,
        profile.id,
        profile.clerk_user_id,
        profile.email,
        profile.store_name ?? null,
        await sha256Hex(token),
        new Date(now).toISOString(),
        new Date(deadlineMs).toISOString()
      )
      .run();
    result.notified.push(profile.email);
    const store = profile.store_name ? ` (${escapeTelegramHtml(profile.store_name)})` : '';
    notifiedLines.push(`• ${escapeTelegramHtml(profile.email)}${store}`);
  }

  const blocks: string[] = [];
  if (notifiedLines.length) {
    blocks.push(
      `📧 <b>Aviso de cuenta inactiva enviado</b> — se eliminan el ${formatDateCo(now + GRACE_DAYS * DAY_MS)} si no vuelven:\n${notifiedLines.join('\n')}`
    );
  }
  if (deletedLines.length) blocks.push(`🗑️ <b>Cuentas inactivas eliminadas</b>\n${deletedLines.join('\n')}`);
  if (result.kept.length) {
    blocks.push(`✅ <b>Volvieron y se conservan</b>\n${result.kept.map((e) => `• ${escapeTelegramHtml(e)}`).join('\n')}`);
  }
  if (result.skipped.length) {
    blocks.push(
      `⚠️ <b>Limpieza de cuentas: pendientes</b>\n${result.skipped
        .map((s) => `• ${escapeTelegramHtml(s.email)}: ${escapeTelegramHtml(s.reason)}`)
        .join('\n')}`
    );
  }
  if (blocks.length) await notifySuperadmins(db, blocks.join('\n\n'), env.TELEGRAM_BOT_TOKEN);

  return result;
}

// ---------------------------------------------------------------- Rutas públicas

export async function findNoticeByToken(env: Env, token: string): Promise<NoticeRow | null> {
  if (!/^[0-9a-f]{64}$/.test(token)) return null;
  return env.DB.prepare('SELECT * FROM inactive_account_notices WHERE token_hash = ?')
    .bind(await sha256Hex(token))
    .first<NoticeRow>();
}

export async function keepByNotice(env: Env, notice: NoticeRow): Promise<boolean> {
  if (notice.status !== 'pending') return false;
  await markResolved(env, notice.id, 'kept');
  await notifySuperadmins(
    env.DB,
    `✅ <b>Eligió conservar su cuenta</b> (correo de inactividad)\n• ${escapeTelegramHtml(notice.email)}`,
    env.TELEGRAM_BOT_TOKEN
  );
  return true;
}

/** "julian@gmail.com" -> "ju***@gmail.com" (la página pública no muestra el correo completo). */
export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 2)}***@${domain}`;
}
