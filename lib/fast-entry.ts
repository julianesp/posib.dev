/**
 * Entrada rápida al dashboard.
 *
 * La pantalla de carga con el logo animado se ve SOLO al iniciar sesión. En las
 * cargas siguientes (abrir la app, recargar) se entra de una con lo último que
 * se verificó y la verificación real corre por detrás; si algo cambió (p. ej.
 * venció la suscripción) la interfaz se actualiza sola. El Worker sigue
 * validando cada petición, así que esto solo acelera lo que se pinta.
 *
 * ¿Cómo se sabe que es un inicio de sesión nuevo? Clerk guarda en la cookie
 * `__client_uat` (legible por JS) la hora del último cambio de sesión: cambia
 * al entrar y al salir, no al refrescar el token. Si no coincide con la del
 * caché, es una sesión nueva → se muestra la presentación.
 */
import type { SubscriptionStatus } from './types';

export const ACCESS_CACHE_KEY = 'posib-access-cache';
const MAX_AGE_MS = 12 * 60 * 60 * 1000; // 12 h: después se vuelve a mostrar la carga

export interface AccessCache {
  clientUat: string;
  tenantId: string | null;
  isSuperAdmin: boolean;
  isTeamMember: boolean;
  subscriptionInfo: SubscriptionStatus;
  at: number;
}

/** Valor de la cookie __client_uat de Clerk (en desarrollo lleva sufijo). */
export function readClientUat(cookie: string = typeof document !== 'undefined' ? document.cookie : ''): string | null {
  const m = cookie.match(/(?:^|;\s*)__client_uat(?:_[^=]*)?=([^;]*)/);
  const v = m?.[1];
  return v && v !== '0' ? v : null;
}

export function readAccessCache(now = Date.now()): AccessCache | null {
  try {
    const uat = readClientUat();
    if (!uat) return null;
    const raw = localStorage.getItem(ACCESS_CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as AccessCache;
    if (c.clientUat !== uat || now - c.at > MAX_AGE_MS) return null;
    if ((c.tenantId ?? null) !== (localStorage.getItem('selected_tenant_id') ?? null)) return null;
    if (!c.subscriptionInfo || c.subscriptionInfo.status === 'unknown') return null;
    return c;
  } catch {
    return null;
  }
}

export function saveAccessCache(data: Omit<AccessCache, 'clientUat' | 'tenantId' | 'at'>): void {
  try {
    const uat = readClientUat();
    if (!uat || data.subscriptionInfo.status === 'unknown') return;
    const cache: AccessCache = {
      ...data,
      clientUat: uat,
      tenantId: localStorage.getItem('selected_tenant_id'),
      at: Date.now(),
    };
    localStorage.setItem(ACCESS_CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* localStorage lleno o bloqueado: se verá la carga, no es grave */
  }
}

/**
 * Script que corre ANTES de pintar (en el <head> de app/layout.tsx): si hay caché
 * válido marca <html data-fast-entry> y el CSS esconde la pantalla de carga
 * desde el primer cuadro, sin esperar a React. Misma regla que readAccessCache.
 */
export const FAST_ENTRY_SCRIPT = `(function(){try{
if(!/^\\/dashboard(\\/|$)/.test(location.pathname))return;
var m=document.cookie.match(/(?:^|;\\s*)__client_uat(?:_[^=]*)?=([^;]*)/);var u=m&&m[1];if(!u||u==="0")return;
var c=JSON.parse(localStorage.getItem(${JSON.stringify(ACCESS_CACHE_KEY)})||"null");if(!c)return;
if(c.clientUat!==u||Date.now()-c.at>${MAX_AGE_MS})return;
if((c.tenantId||null)!==(localStorage.getItem("selected_tenant_id")||null))return;
if(!c.subscriptionInfo||c.subscriptionInfo.status==="unknown")return;
document.documentElement.setAttribute("data-fast-entry","");
}catch(e){}})();`;
