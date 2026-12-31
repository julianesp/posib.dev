import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { geminiJson } from '@/lib/ayuda/responder';
import { limpiarDatos, promptConsejos } from '@/lib/business-status';
import { hasAIAccess } from '@/lib/cloudflare-subscription-helpers';
import type { UserProfile } from '@/lib/types';

const WORKER_URL =
  process.env.NEXT_PUBLIC_WORKER_URL || 'https://tienda-pos-api.julii1295.workers.dev';

export const maxDuration = 60;

/**
 * Consejos de Gemini para «Estado de tu negocio» (Panel de control). Recibe solo
 * cifras. Clave de la tienda o, si no tiene, la del sistema (igual que el
 * Diagnóstico de Análisis IA); la app los pide una vez al día por equipo.
 */
export async function POST(request: NextRequest) {
  try {
    const { userId, getToken } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const body = await request.json().catch(() => null);
    const datos = limpiarDatos(body?.datos);
    if (!datos || datos.ventas <= 0) return NextResponse.json({ error: 'Datos requeridos' }, { status: 400 });

    const token = await getToken();
    const tenant = request.headers.get('X-Tenant-ID');
    const profileRes = await fetch(`${WORKER_URL}/api/user-profiles`, {
      headers: { Authorization: `Bearer ${token}`, ...(tenant ? { 'X-Tenant-ID': tenant } : {}) },
    });
    if (!profileRes.ok) return NextResponse.json({ error: 'No se pudo cargar tu perfil.' }, { status: 400 });
    const data = await profileRes.json();
    const profile = (data.data || data) as UserProfile;
    const apiKey = profile.gemini_api_key?.trim() || process.env.GEMINI_API_KEY;
    if (!hasAIAccess(profile) || !apiKey) {
      return NextResponse.json({ error: 'Los consejos con IA no están disponibles en tu plan.' }, { status: 403 });
    }

    const out = await geminiJson<{ consejos?: unknown }>(apiKey, promptConsejos(datos));
    const consejos = (Array.isArray(out.consejos) ? out.consejos : [])
      .filter((c): c is string => typeof c === 'string' && !!c.trim())
      .slice(0, 3)
      .map((c) => c.trim().slice(0, 300));
    if (consejos.length === 0) throw new Error('La IA no respondió bien. Intenta de nuevo.');
    return NextResponse.json({ success: true, consejos });
  } catch (error) {
    console.error('Error en estado del negocio:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'No se pudieron traer los consejos.' },
      { status: 500 },
    );
  }
}
