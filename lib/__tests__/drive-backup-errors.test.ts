import { classifyDriveApiError, classifyTokenError, driveErrorMessage } from '../drive-backup-errors';

const googleError = (status: number, reason: string, message = 'x') =>
  JSON.stringify({ error: { code: status, message, errors: [{ reason, message }] } });

describe('clasificación de errores de Google Drive', () => {
  it('Drive lleno', () => {
    expect(classifyDriveApiError(403, googleError(403, 'storageQuotaExceeded'))).toBe('storage_full');
    expect(
      classifyDriveApiError(403, '{"error":{"message":"The user\'s Drive storage quota has been exceeded."}}')
    ).toBe('storage_full');
  });

  it('permiso perdido o token vencido', () => {
    expect(classifyTokenError(400, '{"error":"invalid_grant","error_description":"Token has been expired or revoked."}')).toBe('reconnect');
    expect(classifyDriveApiError(401, googleError(401, 'authError'))).toBe('reconnect');
    expect(classifyDriveApiError(403, googleError(403, 'insufficientPermissions'))).toBe('reconnect');
  });

  it('carpeta borrada', () => {
    expect(classifyDriveApiError(404, googleError(404, 'notFound'))).toBe('folder_missing');
    expect(classifyDriveApiError(403, googleError(403, 'insufficientFilePermissions'))).toBe('folder_missing');
  });

  it('lo demás es del sistema y se reintenta solo', () => {
    expect(classifyDriveApiError(500, 'Internal error')).toBe('system');
    expect(classifyDriveApiError(403, googleError(403, 'userRateLimitExceeded'))).toBe('system');
    expect(classifyTokenError(500, 'backend error')).toBe('system');
  });

  it('mensajes para el tendero sin el texto técnico de Google', () => {
    expect(driveErrorMessage('storage_full')).toContain('lleno');
    expect(driveErrorMessage('system')).not.toMatch(/\{|error/i);
  });
});
