/**
 * Clasifica los errores de Google al respaldar en Drive, para saber si el
 * tendero tiene que hacer algo (liberar espacio, volver a conectar) o si es una
 * falla del sistema que se reintenta sola.
 */

export type DriveErrorCode = 'storage_full' | 'reconnect' | 'folder_missing' | 'system';

export class DriveBackupError extends Error {
  readonly code: DriveErrorCode;

  constructor(code: DriveErrorCode, message: string) {
    super(message);
    this.name = 'DriveBackupError';
    this.code = code;
  }
}

/** Razones de Google (error.errors[].reason o error.status) que conocemos. */
function googleReasons(body: string): string[] {
  try {
    const json = JSON.parse(body) as {
      error?:
        | string
        | {
            status?: string;
            message?: string;
            errors?: Array<{ reason?: string }>;
            details?: Array<{ reason?: string }>;
          };
    };
    const err = json.error;
    if (typeof err === 'string') return [err];
    if (!err) return [];
    return [
      err.status,
      ...(err.errors || []).map((e) => e.reason),
      ...(err.details || []).map((d) => d.reason),
    ].filter((r): r is string => !!r);
  } catch {
    return [];
  }
}

/**
 * Error del endpoint de tokens (refrescar el permiso). `invalid_grant` = el
 * tendero quitó el acceso, cambió la contraseña o el permiso caducó.
 */
export function classifyTokenError(status: number, body: string): DriveErrorCode {
  const reasons = googleReasons(body);
  if (reasons.includes('invalid_grant') || reasons.includes('unauthorized_client')) {
    return 'reconnect';
  }
  if (status === 400 && /invalid_grant/.test(body)) return 'reconnect';
  return 'system';
}

/** Error de la API de Drive (subir, buscar, crear carpeta). */
export function classifyDriveApiError(status: number, body: string): DriveErrorCode {
  const reasons = googleReasons(body);
  if (
    reasons.includes('storageQuotaExceeded') ||
    reasons.includes('quotaExceeded') ||
    /storage quota has been exceeded/i.test(body)
  ) {
    return 'storage_full';
  }
  if (status === 401) return 'reconnect';
  if (
    status === 403 &&
    (reasons.includes('insufficientPermissions') ||
      reasons.includes('insufficientFilePermissions') ||
      reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
      reasons.includes('PERMISSION_DENIED'))
  ) {
    // Sin permiso sobre la carpeta (p. ej. la borró y quedó en otra cuenta):
    // se intenta con una carpeta nueva antes de pedirle reconectar.
    if (reasons.includes('insufficientFilePermissions')) return 'folder_missing';
    return 'reconnect';
  }
  if (status === 404) return 'folder_missing';
  return 'system';
}

/** Texto corto y claro para el tendero (sin el JSON de Google). */
export function driveErrorMessage(code: DriveErrorCode): string {
  switch (code) {
    case 'storage_full':
      return 'Tu Google Drive está lleno. Libera espacio y la copia se guarda sola.';
    case 'reconnect':
      return 'Google Drive dejó de dar permiso a posib. Vuelve a conectarlo.';
    case 'folder_missing':
      return 'No se encontró la carpeta de copias en tu Drive.';
    default:
      return 'No se pudo guardar la copia. Se vuelve a intentar sola.';
  }
}
