// Píxel de Meta (Facebook/Instagram Ads) de posib.dev.
//
// Mide las visitas a la web pública y el registro de cuentas nuevas para saber
// cuántas vienen de los anuncios de Facebook. NO se carga en el panel de los
// tenderos ni en las tiendas públicas de cada cliente (/dashboard, /store,
// /tienda): ahí hay datos de terceros que no deben ir a Meta.
//
// El ID viene del conjunto de datos «posib.dev» del portafolio «Posib» en el
// Administrador de eventos de Meta. Se puede sobrescribir por variable de
// entorno si algún día cambia.

export const META_PIXEL_ID =
  process.env.NEXT_PUBLIC_META_PIXEL_ID || '2978236995890135';

type FbqFn = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  loaded?: boolean;
  version?: string;
  push?: unknown;
};

type PixelWindow = Window & {
  fbq?: FbqFn;
  _fbq?: FbqFn;
  __posibPixelInit?: boolean;
};

// Rutas donde NUNCA se carga el Píxel (datos de tenderos y de sus clientes).
const RUTAS_EXCLUIDAS = ['/dashboard', '/store', '/tienda', '/api', '/team'];

/** ¿Es una página pública de posib.dev donde se puede medir la visita? */
export function esRutaPublicaMedible(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return !RUTAS_EXCLUIDAS.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );
}

/**
 * Carga fbevents.js y registra el Píxel (una sola vez). Devuelve fbq o null si
 * no hay navegador. Es idempotente: se puede llamar las veces que haga falta.
 */
export function loadMetaPixel(): FbqFn | null {
  if (typeof window === 'undefined') return null;
  const w = window as PixelWindow;

  if (!w.fbq) {
    // Stub oficial de Meta: encola llamadas hasta que fbevents.js termine de cargar.
    const n: FbqFn = function (...args: unknown[]) {
      if (n.callMethod) n.callMethod(...args);
      else n.queue!.push(args);
    } as FbqFn;
    if (!w._fbq) w._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    w.fbq = n;

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }

  if (!w.__posibPixelInit) {
    w.__posibPixelInit = true;
    w.fbq('init', META_PIXEL_ID);
  }
  return w.fbq;
}

/** Registra una visita (PageView) en una página pública. */
export function trackMetaPageView(): void {
  const fbq = loadMetaPixel();
  if (fbq) fbq('track', 'PageView');
}

/**
 * Registra el evento «registro completado» (CompleteRegistration) en Meta.
 * Se deduplica por usuario: se dispara desde /sign-up y desde el respaldo
 * global (SignupConversionTracker) y solo debe contar una vez.
 */
export function trackMetaSignup(userId?: string): void {
  if (typeof window === 'undefined') return;

  const key = `meta_signup_${userId || 'anon'}`;
  try {
    if (localStorage.getItem(key)) return;
  } catch {
    // localStorage bloqueado: seguimos y dejamos que Meta deduplique.
  }

  const fbq = loadMetaPixel();
  if (!fbq) return;

  fbq('track', 'CompleteRegistration', { value: 1.0, currency: 'COP' });

  try {
    localStorage.setItem(key, '1');
  } catch {
    // sin acceso a localStorage: no pasa nada
  }
}
