/**
 * Tienda a la que se le conecta (o desconecta) Google Drive.
 *
 * Una misma cuenta puede ser dueña de una tienda y empleada de otra. Sin
 * X-Tenant-ID el Worker elige la tienda donde es empleada, y el Drive quedaba
 * guardado en la tienda equivocada (ene 2027). Por eso se manda siempre la
 * tienda activa y se comprueba que la cuenta sea la dueña: /api/backup es solo
 * para dueños y responde 403 a un empleado.
 */

const API_URL =
  process.env.NEXT_PUBLIC_CLOUDFLARE_API_URL || 'https://tienda-pos-api.julii1295.workers.dev';

export class DriveOwnerError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function getDriveOwnerProfile(
  token: string,
  tenantId: string | null
): Promise<{ id: string; store_name?: string | null }> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (tenantId) headers['X-Tenant-ID'] = tenantId;

  const access = await fetch(`${API_URL}/api/backup/settings`, { headers });
  if (access.status === 403) {
    throw new DriveOwnerError('Solo el dueño de la tienda puede conectar o desconectar Google Drive', 403);
  }
  if (!access.ok) throw new DriveOwnerError('No se pudo revisar tu tienda, intenta de nuevo', 502);

  const res = await fetch(`${API_URL}/api/user-profiles`, { headers });
  if (!res.ok) throw new DriveOwnerError('No se pudo obtener el perfil de la tienda', 502);
  const json = await res.json();
  const profile = json.data || json;
  if (!profile?.id) throw new DriveOwnerError('No se encontró el perfil de la tienda', 502);
  return profile;
}
