import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { disconnectDrive } from '@/lib/backup-worker';
import { DriveOwnerError, getDriveOwnerProfile } from '@/lib/drive-owner-profile';

export const runtime = 'nodejs';

/** Desconecta Google Drive: borra las credenciales del tenant y desactiva el respaldo. */
export async function POST(request: NextRequest) {
  try {
    const { getToken, userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const token = await getToken();
    if (!token) return NextResponse.json({ error: 'No se pudo obtener el token' }, { status: 401 });

    // La tienda activa, comprobando que la cuenta sea su dueña.
    const profile = await getDriveOwnerProfile(token, request.headers.get('X-Tenant-ID'));

    await disconnectDrive(profile.id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[backup/disconnect] Error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Error al desconectar' },
      { status: error instanceof DriveOwnerError ? error.status : 500 }
    );
  }
}
