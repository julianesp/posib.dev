import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { buildConsentUrl, googleRedirectUri } from '@/lib/google-drive';
import { signState } from '@/lib/backup-state';
import { DriveOwnerError, getDriveOwnerProfile } from '@/lib/drive-owner-profile';

export const runtime = 'nodejs';

/**
 * Inicia la conexión con Google Drive. Resuelve el perfil del tendero para
 * conocer su user_profile_id y nombre de tienda, los firma en el `state` y
 * redirige a la pantalla de consentimiento de Google.
 */
export async function GET(request: NextRequest) {
  try {
    const { getToken, userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const token = await getToken();
    if (!token) return NextResponse.json({ error: 'No se pudo obtener el token' }, { status: 401 });

    const profile = await getDriveOwnerProfile(token, request.nextUrl.searchParams.get('tenant'));

    const state = signState({
      clerkUserId: userId,
      userProfileId: profile.id,
      storeName: profile.store_name || 'Mi tienda',
    });

    return NextResponse.redirect(buildConsentUrl(state, googleRedirectUri(request.nextUrl.origin)));
  } catch (error) {
    console.error('[backup/connect] Error:', error);
    // Es una navegación del navegador: se vuelve a Configuración con el motivo.
    const url = new URL('/dashboard/config', request.nextUrl.origin);
    url.searchParams.set('drive', 'error');
    url.searchParams.set(
      'drive_msg',
      error instanceof DriveOwnerError ? error.message : 'No se pudo iniciar la conexión con Google'
    );
    url.hash = 'google-drive';
    return NextResponse.redirect(url);
  }
}
