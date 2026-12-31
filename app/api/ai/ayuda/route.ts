import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import guias from '@/lib/ayuda/guias.generated.json';
import type { GuiaAyuda } from '@/lib/ayuda/ayuda';
import { responderDuda } from '@/lib/ayuda/responder';
import { hasAIAccess } from '@/lib/cloudflare-subscription-helpers';
import type { UserProfile } from '@/lib/types';

const WORKER_URL =
  process.env.NEXT_PUBLIC_WORKER_URL || 'https://tienda-pos-api.julii1295.workers.dev';

export const maxDuration = 30;

/**
 * Duda escrita por el tendero → respuesta de Gemini basada en docs/ayuda.
 * Solo con la clave de Gemini de la propia tienda. No ejecuta nada.
 */
export async function POST(request: NextRequest) {
  try {
    const { userId, getToken } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const pregunta = typeof body?.pregunta === 'string' ? body.pregunta.trim().slice(0, 300) : '';
    const tema = typeof body?.tema === 'string' ? body.tema : '';
    if (pregunta.length < 4) {
      return NextResponse.json({ error: 'Escribe tu duda con un poco más de detalle.' }, { status: 400 });
    }

    const token = await getToken();
    const tenant = request.headers.get('X-Tenant-ID');
    const profileRes = await fetch(`${WORKER_URL}/api/user-profiles`, {
      headers: { Authorization: `Bearer ${token}`, ...(tenant ? { 'X-Tenant-ID': tenant } : {}) },
    });
    if (!profileRes.ok) {
      return NextResponse.json({ error: 'No se pudo cargar tu perfil.' }, { status: 400 });
    }
    const data = await profileRes.json();
    const profile = (data.data || data) as UserProfile;
    const apiKey = profile.gemini_api_key?.trim();
    if (!hasAIAccess(profile) || !apiKey) {
      return NextResponse.json(
        { error: 'Para preguntarle a la IA conecta tu clave de Gemini en Configuración.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      success: true,
      ...(await responderDuda(guias as GuiaAyuda[], pregunta, tema, apiKey)),
    });
  } catch (error) {
    console.error('Error en la ayuda con IA:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'No se pudo responder. Intenta de nuevo.' },
      { status: 500 }
    );
  }
}
