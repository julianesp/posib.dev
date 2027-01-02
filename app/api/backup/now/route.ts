import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { DriveOwnerError, getDriveOwnerProfile } from '@/lib/drive-owner-profile';
import { runDriveBackup } from '@/lib/run-drive-backup';

export const runtime = 'nodejs';
export const maxDuration = 60;

/** Copia manual: el dueño guarda en su Drive las ventas de hoy (día de Colombia). */
export async function POST(request: NextRequest) {
  try {
    const { getToken, userId } = await auth();
    const token = userId ? await getToken() : null;
    if (!token) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const profile = await getDriveOwnerProfile(token, request.headers.get('X-Tenant-ID'));
    const today = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString().split('T')[0];
    const result = await runDriveBackup(profile.id, today);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error('[backup/now] Error:', error);
    return NextResponse.json(
      { error: error instanceof DriveOwnerError ? error.message : 'No se pudo guardar la copia' },
      { status: error instanceof DriveOwnerError ? error.status : 500 }
    );
  }
}
