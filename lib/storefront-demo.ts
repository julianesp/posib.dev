/**
 * Tiendas de ejemplo: se pueden recorrer, pero no reciben pedidos ni pagos.
 * El Worker tiene la misma lista (cloudflare-migration/src/routes/storefront.ts).
 */
export const DEMO_STORE_SLUGS = ['neurai'];

export const isDemoStore = (slug?: string | null) =>
  !!slug && DEMO_STORE_SLUGS.includes(slug.toLowerCase());

export const DEMO_STORE_MESSAGE =
  'Esta es una página de ejemplo: no se pueden hacer pedidos ni pagos.';
