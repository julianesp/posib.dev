import { NextRequest, NextResponse } from 'next/server';
import { runDriveBackup } from '@/lib/run-drive-backup';

export const runtime = 'nodejs';
export const maxDuration = 60;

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

  const result = await runDriveBackup(userProfileId, date);
  return NextResponse.json(result.body, { status: result.status });
}
