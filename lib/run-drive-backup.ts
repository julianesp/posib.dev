import {
  getDriveCredentials,
  getSalesForDay,
  recordBackup,
  updateDriveFolder,
} from './backup-worker';
import { buildDailyBackupExcel } from './backup-excel';
import {
  refreshAccessToken,
  ensureBackupFolder,
  isFolderUsable,
  uploadFileToDrive,
  getDriveStorage,
} from './google-drive';
import { DriveBackupError, type DriveErrorCode } from './drive-backup-errors';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface DriveBackupResult {
  status: number;
  body: {
    success?: boolean;
    /** true si el resultado quedó guardado en D1 (bien o mal). */
    recorded?: boolean;
    sales_count?: number;
    file?: string;
    error?: string;
    error_code?: DriveErrorCode;
  };
}

/**
 * Hace la copia de un día de una tienda: consulta las ventas, arma el Excel, lo
 * sube a Drive y registra el resultado. La usan el cron (/api/backup/run) y el
 * botón «Guardar ahora» (/api/backup/now). Repetirla el mismo día reemplaza el
 * archivo, no lo duplica.
 */
export async function runDriveBackup(userProfileId: string, date: string): Promise<DriveBackupResult> {
  try {
    const creds = await getDriveCredentials(userProfileId);
    if (!creds) {
      return { status: 404, body: { error: 'Tenant sin Google conectado' } };
    }

    const sales = await getSalesForDay(userProfileId, date);

    // Access token fresco a partir del refresh_token guardado.
    const accessToken = await refreshAccessToken(creds.google_refresh_token);

    // La carpeta guardada puede haberse borrado o estar en la papelera: si no
    // sirve, se crea (o reutiliza) otra con el mismo nombre y se guarda.
    const folderName = `Copias POS - ${creds.store_name || 'Mi tienda'}`;
    let folderId = creds.drive_folder_id;
    if (!folderId || !(await isFolderUsable(accessToken, folderId))) {
      folderId = await ensureBackupFolder(accessToken, folderName);
      await updateDriveFolder(userProfileId, folderId).catch((err) =>
        console.error('[backup/run] No se pudo guardar la carpeta nueva:', err)
      );
    }

    const excel = await buildDailyBackupExcel({
      storeName: creds.store_name || 'Mi tienda',
      date,
      sales,
    });

    const fileName = `ventas-${date}.xlsx`;
    const uploaded = await uploadFileToDrive(accessToken, folderId, fileName, excel, XLSX_MIME);

    // Espacio libre: para avisarle al tendero antes de que se llene.
    const storage = await getDriveStorage(accessToken);

    await recordBackup({
      user_profile_id: userProfileId,
      backup_date: date,
      status: 'uploaded',
      drive_file_id: uploaded.id,
      drive_file_link: uploaded.webViewLink,
      sales_count: sales.length,
      storage,
    });

    return {
      status: 200,
      body: {
        success: true,
        recorded: true,
        sales_count: sales.length,
        file: uploaded.webViewLink,
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error desconocido';
    const code =
      error instanceof DriveBackupError && error.code !== 'folder_missing' ? error.code : 'system';
    console.error('[backup/run] Error:', code, message);

    // Registrar el fallo para que la verificación matutina lo reintente y el
    // tendero vea el aviso (Drive lleno, volver a conectar).
    let recorded = false;
    try {
      await recordBackup({
        user_profile_id: userProfileId,
        backup_date: date,
        status: 'failed',
        error: message.slice(0, 500),
        error_code: code,
      });
      recorded = true;
    } catch (recErr) {
      console.error('[backup/run] No se pudo registrar el fallo:', recErr);
    }

    return { status: 500, body: { error: message, error_code: code, recorded } };
  }
}
