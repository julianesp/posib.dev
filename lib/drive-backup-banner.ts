/**
 * Qué aviso del respaldo en Google Drive ve el dueño de la tienda en el panel.
 *
 * - Sin conectar: se le pide conectarlo (una sola vez; Google exige que el
 *   tendero dé el permiso). "Ahora no" lo esconde 7 días.
 * - Drive lleno o sin permiso: aviso fuerte; "Cerrar" lo esconde hasta mañana.
 * - Casi lleno: aviso suave; se esconde 3 días.
 * - Copias que no se guardan hace más de 2 días por otra falla: se le cuenta
 *   que posib lo sigue intentando (no tiene que hacer nada); 1 día.
 */

export type DriveBannerKind = 'connect' | 'storage_full' | 'reconnect' | 'storage_low' | 'failing';

export interface DriveBackupStatus {
  connected: boolean;
  enabled: boolean;
  connected_at: string | null;
  last_uploaded_date: string | null;
  alert: { code: 'storage_full' | 'storage_low' | 'reconnect'; at: string | null } | null;
  storage: { limit: number | null; usage: number; checked_at: string | null } | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Cuánto se esconde cada aviso al cerrarlo. */
export const DISMISS_MS: Record<DriveBannerKind, number> = {
  connect: 7 * DAY_MS,
  storage_full: DAY_MS,
  reconnect: DAY_MS,
  storage_low: 3 * DAY_MS,
  failing: DAY_MS,
};

/** Fecha YYYY-MM-DD en Colombia (UTC-5). */
function colombiaDate(ms: number): string {
  return new Date(ms - 5 * 60 * 60 * 1000).toISOString().split('T')[0];
}

/** Días completos desde una fecha YYYY-MM-DD (Colombia) hasta hoy. */
export function daysSince(date: string, nowMs: number): number {
  const today = Date.parse(`${colombiaDate(nowMs)}T00:00:00Z`);
  const then = Date.parse(`${date}T00:00:00Z`);
  return Math.round((today - then) / DAY_MS);
}

export function pickDriveBanner(
  status: DriveBackupStatus | null,
  nowMs: number,
  dismissedUntil: Partial<Record<DriveBannerKind, number>> = {}
): DriveBannerKind | null {
  if (!status) return null;
  // API vieja (antes de la migración 047): no dice si hay permiso guardado ni
  // la última copia, así que no se puede saber qué aviso toca.
  if (status.last_uploaded_date === undefined) return null;

  let kind: DriveBannerKind | null = null;
  if (!status.connected) {
    kind = 'connect';
  } else if (!status.enabled) {
    // El tendero pausó el respaldo a propósito en Configuración.
    kind = null;
  } else if (status.alert?.code === 'storage_full' || status.alert?.code === 'reconnect') {
    kind = status.alert.code;
  } else {
    // Sin copia guardada en más de 2 días (contando desde que conectó).
    const reference =
      status.last_uploaded_date ||
      (status.connected_at ? colombiaDate(Date.parse(status.connected_at)) : null);
    if (reference && daysSince(reference, nowMs) > 2) kind = 'failing';
    else if (status.alert?.code === 'storage_low') kind = 'storage_low';
  }

  if (!kind) return null;
  const until = dismissedUntil[kind];
  if (until && until > nowMs) return null;
  return kind;
}

/** Libres en MB (redondeado) o null si la cuenta no tiene límite. */
export function freeMegabytes(storage: DriveBackupStatus['storage']): number | null {
  if (!storage || storage.limit === null) return null;
  return Math.max(0, Math.round((storage.limit - storage.usage) / (1024 * 1024)));
}
