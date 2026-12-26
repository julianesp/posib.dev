/**
 * Precio para la tienda online (pedidos web), distinto del precio del local.
 *
 * - Si el producto tiene "Precio online" propio (products.online_price > 0),
 *   se cobra ese, tal cual.
 * - Si no, el precio de venta del local con el aumento que el tendero puso en
 *   Tienda Online (user_profiles.store_online_markup, en %), redondeado a los
 *   $100 más cercanos y nunca por debajo del precio del local.
 * - Sin aumento (0 o vacío) el precio online es igual al del local, sin redondeo.
 *
 * Lo usan el Worker (catálogo, detalle, remesa y pedidos web) y el panel
 * (vista previa en el formulario del producto y en Tienda Online), para que lo
 * que ve el tendero sea lo mismo que paga el cliente.
 */

/** Aumento máximo permitido (en %). Más que esto casi siempre es un error de tecleo. */
export const MAX_ONLINE_MARKUP = 100;

/** Redondeo del precio con aumento (pesos colombianos). */
export const ONLINE_PRICE_ROUNDING = 100;

/** Deja el aumento en un número válido entre 0 y MAX_ONLINE_MARKUP. */
export function normalizeOnlineMarkup(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n * 100) / 100, MAX_ONLINE_MARKUP);
}

/** Precio online propio del producto, o null si no tiene (vacío, 0 o inválido). */
export function normalizeOnlinePriceOverride(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/** Precio que paga el cliente en la tienda online por una unidad (antes de ofertas). */
export function onlinePrice(
  salePrice: unknown,
  markupPercent: unknown,
  override?: unknown
): number {
  const own = normalizeOnlinePriceOverride(override);
  if (own !== null) return own;

  const base = Number(salePrice) || 0;
  const markup = normalizeOnlineMarkup(markupPercent);
  if (base <= 0 || markup === 0) return base;

  const raised = base * (1 + markup / 100);
  const rounded = Math.round(raised / ONLINE_PRICE_ROUNDING) * ONLINE_PRICE_ROUNDING;
  return Math.max(rounded, base);
}
