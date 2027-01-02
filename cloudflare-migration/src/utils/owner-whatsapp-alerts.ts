/**
 * Aviso por WhatsApp al dueño cuando un empleado le pide autorización.
 *
 * Sale de un número de posib (WHATSAPP_ALERTS_PHONE_ID + el secreto
 * WHATSAPP_ALERTS_TOKEN), así sirve aunque la tienda no haya conectado su
 * WhatsApp. Sin esas dos llaves la función queda apagada y no se ofrece.
 * La plantilla 'autorizacion_pendiente' tiene que estar aprobada en esa cuenta.
 */
import type { Env } from '../types';
import { sendTemplate, type TemplateDef } from './whatsapp';

/** {{1}} empleado, {{2}} qué quiere hacer, {{3}} motivo. */
export const APPROVAL_TEMPLATE: TemplateDef = {
  name: 'autorizacion_pendiente',
  language: 'es',
  category: 'UTILITY',
  body:
    '{{1}} te pide autorización en posib. Solicitud: {{2}}. Motivo: {{3}}. ' +
    'Entra a posib.dev, en Autorizaciones, para aprobarla o rechazarla.',
  example: ['Ana', 'Cambiar el producto «Pan tajado»: precio: $2.500 → $2.000', 'Bajó el precio del proveedor'],
};

export function ownerAlertsAvailable(env: Env): boolean {
  return !!(env.WHATSAPP_ALERTS_PHONE_ID && env.WHATSAPP_ALERTS_TOKEN);
}

/** WhatsApp no acepta saltos de línea en los valores; se recorta para que el mensaje siga corto. */
function clean(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function buildApprovalParams(input: { requester: string; summary: string; reason: string }): string[] {
  return [
    clean(input.requester, 60) || 'Un empleado',
    clean(input.summary, 400) || 'un cambio',
    clean(input.reason, 200) || 'sin motivo',
  ];
}

/** Nunca lanza: si WhatsApp falla, la solicitud sigue en la campana y en Telegram. */
export async function notifyOwnerByWhatsApp(
  env: Env,
  tenantId: string,
  input: { requester: string; summary: string; reason: string },
): Promise<boolean> {
  if (!ownerAlertsAvailable(env)) return false;
  try {
    const row = await env.DB
      .prepare('SELECT phone FROM owner_whatsapp_alerts WHERE user_profile_id = ? AND enabled = 1')
      .bind(tenantId)
      .first<{ phone: string }>();
    if (!row) return false;
    let error: string | null = null;
    try {
      await sendTemplate(
        env.WHATSAPP_ALERTS_PHONE_ID!, env.WHATSAPP_ALERTS_TOKEN!, row.phone, APPROVAL_TEMPLATE, buildApprovalParams(input),
      );
    } catch (err) {
      error = err instanceof Error ? err.message.slice(0, 300) : 'Error desconocido';
      console.error('[approvals] WhatsApp al dueño falló:', error);
    }
    await env.DB
      .prepare('UPDATE owner_whatsapp_alerts SET last_error = ? WHERE user_profile_id = ?')
      .bind(error, tenantId)
      .run();
    return !error;
  } catch (err) {
    console.error('[approvals] No se pudo avisar por WhatsApp:', err);
    return false;
  }
}
