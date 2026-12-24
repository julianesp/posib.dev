import { NextRequest, NextResponse } from 'next/server';
import {
  getDriveCredentials,
  getSalesForDay,
  recordBackup,
  updateDriveFolder,
} from '@/lib/backup-worker';
import { buildDailyBackupExcel } from '@/lib/backup-excel';
import {
  refreshAccessToken,
  ensureBackupFolder,
  isFolderUsable,
  uploadFileToDrive,
  getDriveStorage,
} from '@/lib/google-drive';
import { DriveBackupError } from '@/lib/drive-backup-errors';

export const runtime = 'nodejs';
export const maxDuration = 60;

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Ejecuta la copia de un día para un tenant: consulta las ventas, arma el Excel,
 * refresca el token de Google, sube el archivo a Drive y registra el resultado.
 *
 * Autenticado por CRON_SECRET (X-Cron-Secret): lo llama el cron del Worker, tanto
 * en el disparo puntual de la noche como en la verificación/reintento de la mañana.
 * No hay sesión de usuario aquí.
 *
 * Responde `recorded: true` cuando dejó el resultado guardado en D1 (bien o mal);
 * si no, el Worker registra el fallo él mismo para que no pase en silencio.
 */
export async function POST(request: NextRequest) {
  // Guard: solo el cron (con el secret) puede ejecutar respaldos.
  const provided = request.headers.get('X-Cron-Secret');
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Falta CRON_SECRET en posib.dev' }, { status: 401 });
  }
  if (provided !== process.env.CRON_SECRET) {
    return NextResponse.json(
      { error: 'CRON_SECRET distinto entre el Worker de la API y posib.dev' },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const userProfileId = body?.user_profile_id as string | undefined;
  const date = body?.date as string | undefined;

  if (!userProfileId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Parámetros inválidos' }, { status: 400 });
  }

  try {
    const creds = await getDriveCredentials(userProfileId);
    if (!creds) {
      return NextResponse.json({ error: 'Tenant sin Google conectado' }, { status: 404 });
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

    return NextResponse.json({
      success: true,
      recorded: true,
      sales_count: sales.length,
      file: uploaded.webViewLink,
    });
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

    return NextResponse.json({ error: message, error_code: code, recorded }, { status: 500 });
  }
}
