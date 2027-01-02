/**
 * WhatsApp Cloud API (Meta) para los recordatorios de fiado.
 *
 * Cada tendero conecta SU número con el Embedded Signup de Meta (la app de
 * neurai es el Tech Provider). Al conectar, el front recibe un `code` que aquí
 * se cambia por un token de negocio de esa cuenta; el token se guarda cifrado
 * (AES-GCM con WHATSAPP_TOKEN_KEY) y el cron lo usa para enviar la plantilla
 * 'recordatorio_fiado' desde el número del tendero.
 *
 * La lógica pura (teléfono, texto de vencimiento, días de envío) no toca la
 * red ni la base de datos para poder probarla sola.
 */

import { colombiaDate, shouldRemindCustomer } from './debt-reminders';

export const GRAPH_VERSION = 'v23.0';
const GRAPH = `https://graph.facebook.com/${GRAPH_VERSION}`;

export const REMINDER_TEMPLATE_NAME = 'recordatorio_fiado';
export const REMINDER_TEMPLATE_LANGUAGE = 'es';
/** Cuerpo de la plantilla. {{1}} cliente, {{2}} tienda, {{3}} saldo, {{4}} vencimiento. */
export const REMINDER_TEMPLATE_BODY =
  'Hola {{1}}, te escribimos de {{2}}. Te recordamos que tienes un saldo pendiente de {{3}}, {{4}}. ' +
  'Puedes acercarte a la tienda a pagar cuando quieras. Si ya pagaste, por favor ignora este mensaje.';
export const REMINDER_TEMPLATE_EXAMPLE = ['María', 'Tienda Don José', '$45.000', 'que vence el 5 de diciembre'];

// ---------------------------------------------------------------------------
// Lógica pura
// ---------------------------------------------------------------------------

/**
 * Teléfono en formato internacional sin '+', como lo pide la API (57XXXXXXXXXX).
 * Acepta celulares colombianos de 10 dígitos (3xx...) con o sin indicativo.
 * Devuelve null si no parece un celular válido.
 */
export function normalizeWhatsAppPhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^3\d{9}$/.test(digits)) return `57${digits}`;
  if (/^573\d{9}$/.test(digits)) return digits;
  // Otros países: se acepta si ya trae indicativo (11 a 15 dígitos), salvo Colombia mal formado.
  if (!digits.startsWith('57') && digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** "que vence hoy" / "que vence el 5 de diciembre" / "que venció el 28 de noviembre". */
export function dueDatePhrase(days: number, now: Date = new Date()): string {
  if (days === 0) return 'que vence hoy';
  const today = colombiaDate(now);
  const due = new Date(Date.parse(`${today}T12:00:00Z`) + days * 24 * 60 * 60 * 1000);
  const text = `${due.getUTCDate()} de ${MONTHS[due.getUTCMonth()]}`;
  return days > 0 ? `que vence el ${text}` : `que venció el ${text}`;
}

/** Día de la semana en Colombia (0 = domingo). */
export function colombiaWeekday(now: Date = new Date()): number {
  return new Date(`${colombiaDate(now)}T12:00:00Z`).getUTCDay();
}

/**
 * ¿Hoy se le manda WhatsApp a este cliente? Mismas fechas que el correo
 * (3 días antes, el día que vence y cada 7 días vencido), pero nunca en
 * domingo: lo que caía en domingo se manda el lunes.
 */
export function shouldSendWhatsAppReminder(days: number, now: Date = new Date()): boolean {
  const weekday = colombiaWeekday(now);
  if (weekday === 0) return false;
  if (shouldRemindCustomer(days)) return true;
  // Lunes: lo que tocaba ayer domingo (ayer faltaba un día más).
  return weekday === 1 && shouldRemindCustomer(days + 1);
}

export function formatCOP(n: number): string {
  return `$${Math.round(n).toLocaleString('es-CO')}`;
}

/** Valores de la plantilla, en orden. WhatsApp no acepta saltos de línea en ellos. */
export function buildReminderParams(input: {
  customerName: string;
  storeName: string;
  debt: number;
  days: number;
  now?: Date;
}): string[] {
  const clean = (s: string) => s.replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim();
  const firstName = clean(input.customerName).split(' ')[0] || 'cliente';
  return [
    firstName,
    clean(input.storeName) || 'tu tienda',
    formatCOP(input.debt),
    dueDatePhrase(input.days, input.now),
  ];
}

// ---------------------------------------------------------------------------
// Cifrado del token (AES-GCM)
// ---------------------------------------------------------------------------

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

async function importKey(keyB64: string | undefined): Promise<CryptoKey> {
  if (!keyB64) throw new Error('Falta WHATSAPP_TOKEN_KEY en el Worker');
  const raw = b64ToBytes(keyB64);
  if (raw.length !== 32) throw new Error('WHATSAPP_TOKEN_KEY debe ser de 32 bytes en base64');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(plain: string, keyB64: string | undefined): Promise<string> {
  const key = await importKey(keyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plain))
  );
  return `v1:${bytesToB64(iv)}:${bytesToB64(ct)}`;
}

const TEST_TOKEN_SECRET = 'whatsapp_test_token';

/**
 * Token para usar con una conexión guardada. La conexión de prueba (cuenta
 * WHATSAPP_TEST_WABA_ID) usa el token largo guardado en app_secrets si sigue
 * vigente y, si no, el WHATSAPP_SYSTEM_TOKEN; las demás, su token cifrado.
 */
export async function connectionToken(
  env: {
    DB?: D1Database;
    WHATSAPP_TOKEN_KEY?: string;
    WHATSAPP_SYSTEM_TOKEN?: string;
    WHATSAPP_TEST_WABA_ID?: string;
  },
  conn: { waba_id?: string; access_token_enc: string }
): Promise<string> {
  if (env.WHATSAPP_TEST_WABA_ID && conn.waba_id === env.WHATSAPP_TEST_WABA_ID) {
    if (env.DB) {
      try {
        const row = await env.DB
          .prepare('SELECT value_enc, expires_at FROM app_secrets WHERE name = ?')
          .bind(TEST_TOKEN_SECRET)
          .first<{ value_enc: string; expires_at: string | null }>();
        if (row && (!row.expires_at || Date.parse(row.expires_at) > Date.now())) {
          return await decryptSecret(row.value_enc, env.WHATSAPP_TOKEN_KEY);
        }
      } catch (err) {
        console.error('WhatsApp: no se pudo leer el token largo de prueba', err);
      }
    }
    if (env.WHATSAPP_SYSTEM_TOKEN) return env.WHATSAPP_SYSTEM_TOKEN;
  }
  return decryptSecret(conn.access_token_enc, env.WHATSAPP_TOKEN_KEY);
}

/**
 * Cambia un token de usuario corto (el de "Generar token" en la página de
 * prueba de la API, ~1 hora) por uno largo (~60 días) y lo guarda cifrado.
 */
export async function storeLongLivedTestToken(
  env: { DB: D1Database; WHATSAPP_TOKEN_KEY?: string },
  shortToken: string,
  appId: string | undefined,
  appSecret: string | undefined
): Promise<{ expires_at: string | null }> {
  if (!appId || !appSecret) throw new Error('Faltan META_APP_ID / META_APP_SECRET en el Worker');
  const url =
    `${GRAPH}/oauth/access_token?grant_type=fb_exchange_token` +
    `&client_id=${encodeURIComponent(appId)}` +
    `&client_secret=${encodeURIComponent(appSecret)}` +
    `&fb_exchange_token=${encodeURIComponent(shortToken)}`;
  const res = await fetch(url);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    const e = data?.error || {};
    throw new GraphError(e.message || `Meta respondió ${res.status}`, res.status, e.code, e.error_subcode);
  }
  const expiresIn = Number(data.expires_in);
  const expiresAt = Number.isFinite(expiresIn) && expiresIn > 0
    ? new Date(Date.now() + expiresIn * 1000).toISOString()
    : null;
  const enc = await encryptSecret(String(data.access_token), env.WHATSAPP_TOKEN_KEY);
  await env.DB
    .prepare(
      `INSERT INTO app_secrets (name, value_enc, expires_at, updated_at) VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(name) DO UPDATE SET value_enc = excluded.value_enc, expires_at = excluded.expires_at, updated_at = datetime('now')`
    )
    .bind(TEST_TOKEN_SECRET, enc, expiresAt)
    .run();
  return { expires_at: expiresAt };
}

export async function decryptSecret(enc: string, keyB64: string | undefined): Promise<string> {
  const [version, ivB64, ctB64] = enc.split(':');
  if (version !== 'v1' || !ivB64 || !ctB64) throw new Error('Formato de secreto cifrado desconocido');
  const key = await importKey(keyB64);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(ivB64) }, key, b64ToBytes(ctB64));
  return new TextDecoder().decode(plain);
}

// ---------------------------------------------------------------------------
// Graph API
// ---------------------------------------------------------------------------

export class GraphError extends Error {
  constructor(message: string, public status: number, public code?: number, public subcode?: number) {
    super(message);
  }
}

async function graph<T = any>(
  path: string,
  token: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(`${GRAPH}/${path}`, {
    method: init.method || 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const e = data?.error || {};
    throw new GraphError(
      e.error_user_msg || e.message || `Meta respondió ${res.status}`,
      res.status,
      e.code,
      e.error_subcode
    );
  }
  return data as T;
}

/** Cambia el `code` del Embedded Signup por el token de negocio del tendero. */
export async function exchangeCodeForToken(
  code: string,
  appId: string | undefined,
  appSecret: string | undefined
): Promise<string> {
  if (!appId || !appSecret) throw new Error('Faltan META_APP_ID / META_APP_SECRET en el Worker');
  const url =
    `${GRAPH}/oauth/access_token?client_id=${encodeURIComponent(appId)}` +
    `&client_secret=${encodeURIComponent(appSecret)}&code=${encodeURIComponent(code)}`;
  const res = await fetch(url);
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new GraphError(data?.error?.message || 'No se pudo validar la conexión con Meta', res.status);
  }
  return data.access_token as string;
}

/** Suscribe la app de neurai a la cuenta del tendero (webhooks de estado). */
export function subscribeAppToWaba(wabaId: string, token: string) {
  return graph(`${wabaId}/subscribed_apps`, token, { method: 'POST' });
}

/** Registra un número NUEVO en la Cloud API (no se usa con coexistencia). */
export function registerPhoneNumber(phoneNumberId: string, token: string, pin: string) {
  return graph(`${phoneNumberId}/register`, token, {
    method: 'POST',
    body: { messaging_product: 'whatsapp', pin },
  });
}

export function getPhoneNumberInfo(phoneNumberId: string, token: string) {
  return graph<{ display_phone_number?: string; verified_name?: string }>(
    `${phoneNumberId}?fields=display_phone_number,verified_name`,
    token
  );
}

/**
 * Número de la cuenta cuando Meta no lo manda al terminar la conexión (pasa con
 * quien ya usa WhatsApp Business). Si hay varios y no se sabe cuál, null.
 */
export async function findPhoneNumberId(wabaId: string, token: string): Promise<string | null> {
  const { data = [] } = await graph<{ data?: Array<{ id: string; is_on_biz_app?: boolean }> }>(
    `${wabaId}/phone_numbers?fields=id,is_on_biz_app`,
    token
  );
  const onApp = data.filter((p) => p.is_on_biz_app);
  const options = onApp.length > 0 ? onApp : data;
  return options.length === 1 ? options[0].id : null;
}

/** Una plantilla de mensaje de posib (la crea en la cuenta de cada tendero). */
export interface TemplateDef {
  name: string;
  language: string;
  category: 'UTILITY' | 'MARKETING';
  body: string;
  example: string[];
}

export const REMINDER_TEMPLATE: TemplateDef = {
  name: REMINDER_TEMPLATE_NAME,
  language: REMINDER_TEMPLATE_LANGUAGE,
  category: 'UTILITY',
  body: REMINDER_TEMPLATE_BODY,
  example: REMINDER_TEMPLATE_EXAMPLE,
};

/** Estado de una plantilla en la cuenta del tendero (null si no existe). */
export async function getTemplateStatus(
  wabaId: string,
  token: string,
  def: Pick<TemplateDef, 'name' | 'language'>
): Promise<string | null> {
  const data = await graph<{ data?: Array<{ name: string; language: string; status: string }> }>(
    `${wabaId}/message_templates?name=${encodeURIComponent(def.name)}&fields=name,language,status`,
    token
  );
  const found = (data.data || []).find((t) => t.name === def.name && t.language === def.language);
  return found?.status ?? null;
}

/** Crea la plantilla en la cuenta del tendero si no existe y devuelve su estado. */
export async function ensureTemplate(wabaId: string, token: string, def: TemplateDef): Promise<string> {
  const existing = await getTemplateStatus(wabaId, token, def);
  if (existing) return existing;
  const created = await graph<{ status?: string }>(`${wabaId}/message_templates`, token, {
    method: 'POST',
    body: {
      name: def.name,
      language: def.language,
      category: def.category,
      components: [
        {
          type: 'BODY',
          text: def.body,
          example: { body_text: [def.example] },
        },
      ],
    },
  });
  return created.status || 'PENDING';
}

/** Envía una plantilla con sus valores. Devuelve el id del mensaje de WhatsApp. */
export async function sendTemplate(
  phoneNumberId: string,
  token: string,
  to: string,
  def: Pick<TemplateDef, 'name' | 'language'>,
  params: string[]
): Promise<string | null> {
  const data = await graph<{ messages?: Array<{ id: string }> }>(`${phoneNumberId}/messages`, token, {
    method: 'POST',
    body: {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: def.name,
        language: { code: def.language },
        components: [
          { type: 'body', parameters: params.map((text) => ({ type: 'text', text })) },
        ],
      },
    },
  });
  return data.messages?.[0]?.id ?? null;
}

/** Estado de la plantilla del recordatorio de fiado (null si no existe). */
export function getReminderTemplateStatus(wabaId: string, token: string): Promise<string | null> {
  return getTemplateStatus(wabaId, token, REMINDER_TEMPLATE);
}

/** Crea la plantilla del recordatorio de fiado si no existe y devuelve su estado. */
export function ensureReminderTemplate(wabaId: string, token: string): Promise<string> {
  return ensureTemplate(wabaId, token, REMINDER_TEMPLATE);
}

/** Envía el recordatorio. Devuelve el id del mensaje de WhatsApp. */
export function sendReminderTemplate(
  phoneNumberId: string,
  token: string,
  to: string,
  params: string[]
): Promise<string | null> {
  return sendTemplate(phoneNumberId, token, to, REMINDER_TEMPLATE, params);
}
