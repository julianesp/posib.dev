/**
 * Estado del sistema para el panel del superadmin.
 *
 * Revisa de verdad las dos piezas de las que dependen las tiendas:
 * - La API (Worker): GET /health, sin sesión.
 * - La base de datos (D1): lee el perfil propio sin caché, que pasa por la
 *   sesión de Clerk y una consulta a D1.
 *
 * No toca el Worker: usa endpoints que ya existen, así que funciona sin
 * desplegar nada nuevo en Cloudflare.
 */

import { getApiBaseUrl, getUserProfile, type GetTokenFn } from '@/lib/cloudflare-api';
import type { UserProfile } from '@/lib/types';

/** Más de esto (en ms) se considera lento. */
export const SLOW_MS = 2500;
/** Pasado esto (en ms) el chequeo se da por fallido. */
export const CHECK_TIMEOUT_MS = 10000;
/** Días hacia adelante para avisar de pruebas que terminan pronto. */
export const TRIAL_SOON_DAYS = 3;

export interface CheckResult {
  ok: boolean;
  /** Milisegundos que tardó; null si no respondió a tiempo. */
  ms: number | null;
}

export type SystemLevel = 'ok' | 'slow' | 'down';

export interface SystemStatus {
  level: SystemLevel;
  title: string;
  detail: string;
  checkedAt: number;
  api: CheckResult;
  db: CheckResult;
}

const formatMs = (ms: number) =>
  ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`;

/** Convierte el resultado de los dos chequeos en lo que muestra el panel. */
export function summarizeSystemStatus(
  api: CheckResult,
  db: CheckResult,
  checkedAt: number
): SystemStatus {
  const base = { checkedAt, api, db };

  if (!api.ok) {
    return {
      ...base,
      level: 'down',
      title: 'La API no responde',
      detail: 'Las tiendas no pueden conectarse al servidor.',
    };
  }
  if (!db.ok) {
    return {
      ...base,
      level: 'down',
      title: 'Falla la base de datos',
      detail: 'La API responde, pero no pudo leer los datos.',
    };
  }

  const slowest = Math.max(api.ms ?? 0, db.ms ?? 0);
  if (slowest > SLOW_MS) {
    return {
      ...base,
      level: 'slow',
      title: 'Sistema lento',
      detail: `La respuesta tardó ${formatMs(slowest)}.`,
    };
  }

  return {
    ...base,
    level: 'ok',
    title: 'Sistema operativo',
    detail: `API y base de datos responden (${formatMs(slowest)}).`,
  };
}

/** Mide cuánto tarda `fn`; falla si lanza error o pasa el tiempo límite. */
export async function timeCheck(
  fn: (signal: AbortSignal) => Promise<unknown>,
  timeoutMs = CHECK_TIMEOUT_MS
): Promise<CheckResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('timeout'));
    }, timeoutMs);
  });

  const start = Date.now();
  try {
    await Promise.race([fn(controller.signal), timeout]);
    return { ok: true, ms: Date.now() - start };
  } catch {
    return { ok: false, ms: null };
  } finally {
    clearTimeout(timer);
  }
}

/** Corre los dos chequeos a la vez y devuelve el estado para el panel. */
export async function checkSystemStatus(getToken: GetTokenFn): Promise<SystemStatus> {
  const [api, db] = await Promise.all([
    timeCheck(async (signal) => {
      const res = await fetch(`${getApiBaseUrl()}/health`, { cache: 'no-store', signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    }),
    timeCheck(() => getUserProfile(getToken, { force: true })),
  ]);
  return summarizeSystemStatus(api, db, Date.now());
}

/**
 * Cuántas tiendas en prueba terminan entre hoy y los próximos `days` días
 * (por fecha del calendario, como en el panel de tiendas).
 */
export function countTrialsEndingSoon(
  stores: Pick<UserProfile, 'subscription_status' | 'trial_end_date'>[],
  now: Date,
  days = TRIAL_SOON_DAYS
): number {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return stores.filter((s) => {
    if (s.subscription_status !== 'trial' || !s.trial_end_date) return false;
    const end = new Date(s.trial_end_date);
    if (Number.isNaN(end.getTime())) return false;
    const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
    const daysLeft = Math.round((endDay - today) / (24 * 60 * 60 * 1000));
    return daysLeft >= 0 && daysLeft <= days;
  }).length;
}
