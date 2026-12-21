/**
 * Programa de referidos ("Recomienda y gana"): el tendero comparte su enlace
 * posib.dev/?ref=CODIGO; cuando la tienda que llega con ese enlace paga su
 * primer mes, quien la recomendó gana un mes gratis. La lógica de verdad (quién
 * recomendó a quién y el mes gratis) vive en el Worker: routes/referrals.ts y
 * apply-payment. Aquí solo lo del navegador: leer el código del enlace,
 * guardarlo mientras la persona crea su cuenta y armar el mensaje para compartir.
 */

export const REFERRAL_PAGE = '/dashboard/referidos';
export const REFERRAL_PARAM = 'ref';
const SITE = 'https://posib.dev';
const STORAGE_KEY = 'posib:referido-pendiente';
// Si abre el enlace y crea la cuenta semanas después, el código sigue valiendo.
const PENDING_TTL_MS = 60 * 24 * 60 * 60 * 1000;

// Igual que el Worker: sin 0/O ni 1/I/L (se dicta y se escribe a mano).
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;

/** "k7x-q2m " -> "K7XQ2M"; '' si no es un código. */
export function normalizeReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const code = raw.toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== CODE_LENGTH) return '';
  for (const ch of code) if (!ALPHABET.includes(ch)) return '';
  return code;
}

export function referralLink(code: string): string {
  return `${SITE}/?${REFERRAL_PARAM}=${encodeURIComponent(code)}`;
}

export function referralShareMessage(code: string): string {
  return (
    'Hola, yo manejo mi tienda con posib: registro las ventas, el inventario y el fiado desde el celular. ' +
    `Pruébalo 30 días gratis con mi enlace: ${referralLink(code)}`
  );
}

export function whatsappShareUrl(code: string): string {
  return `https://wa.me/?text=${encodeURIComponent(referralShareMessage(code))}`;
}

/** Código que trae una dirección (?ref=K7XQ2M), o '' si no trae uno válido. */
export function referralCodeFromUrl(search: string): string {
  try {
    return normalizeReferralCode(new URLSearchParams(search).get(REFERRAL_PARAM) ?? '');
  } catch {
    return '';
  }
}

type Pending = { code: string; at: number };

export function savePendingReferral(code: string, now = Date.now()): void {
  const clean = normalizeReferralCode(code);
  if (!clean) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ code: clean, at: now } satisfies Pending));
  } catch {
    /* sin almacenamiento: puede escribir el código a mano en Recomienda y gana */
  }
}

export function readPendingReferral(now = Date.now()): string {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Partial<Pending>;
    const code = normalizeReferralCode(parsed.code);
    if (!code || typeof parsed.at !== 'number' || now - parsed.at > PENDING_TTL_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return '';
    }
    return code;
  } catch {
    return '';
  }
}

export function clearPendingReferral(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* nada que borrar */
  }
}
