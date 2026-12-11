/**
 * Reglas de la venta que el servidor calcula/valida por su cuenta, para no
 * depender de lo que mande el navegador (un empleado podría alterarlo).
 *
 *  - Puntos ganados por compra (niveles de loyalty_settings o los de siempre).
 *  - Canje de puntos: 100 puntos = 10 % de descuento.
 *  - Precio mínimo con el que un empleado puede vender un producto.
 */
import type { Env } from '../types';

// Igual que DEFAULT_TIERS / REWARD_CONSTANTS de lib/loyalty-helpers.ts del front.
const DEFAULT_TIERS = [
  { min_amount: 0, max_amount: 19999, points: 0 },
  { min_amount: 20000, max_amount: 49999, points: 5 },
  { min_amount: 50000, max_amount: 99999, points: 10 },
  { min_amount: 100000, max_amount: 199999, points: 25 },
  { min_amount: 200000, max_amount: 499999, points: 50 },
  { min_amount: 500000, max_amount: Infinity, points: 100 },
];
export const POINTS_FOR_DISCOUNT = 100;
export const DISCOUNT_PERCENTAGE = 10;

/** Puntos que gana una compra de `amount` pesos en esta tienda. */
export async function pointsForPurchase(env: Env, tenantId: string, amount: number): Promise<number> {
  let tiers = DEFAULT_TIERS;
  try {
    const row = await env.DB.prepare('SELECT enabled, tiers FROM loyalty_settings WHERE user_profile_id = ?')
      .bind(tenantId)
      .first<{ enabled: number; tiers: string }>();
    if (row) {
      if (!row.enabled) return 0;
      const parsed = JSON.parse(row.tiers);
      if (Array.isArray(parsed) && parsed.length > 0) {
        tiers = parsed.map((t: any) => ({
          min_amount: Number(t.min_amount) || 0,
          max_amount: t.max_amount === null || t.max_amount === undefined ? Infinity : Number(t.max_amount),
          points: Number(t.points) || 0,
        }));
      }
    }
  } catch {
    // Tabla o JSON inválido: niveles por defecto.
  }
  const tier = tiers.find((t) => amount >= t.min_amount && amount <= t.max_amount);
  return tier ? tier.points : 0;
}

/** Descuento máximo por canjear puntos sobre un subtotal. */
export function maxRedeemDiscount(subtotal: number): number {
  return Math.round(subtotal * (DISCOUNT_PERCENTAGE / 100));
}

export interface PricedProduct {
  sale_price: number;
  sell_by_unit?: number | boolean | null;
  units_per_package?: number | null;
  price_per_unit?: number | null;
}

export interface ActiveOffer {
  discount_percentage: number | null;
  discount_amount: number | null;
}

/**
 * Precio unitario más bajo con el que se puede vender el producto sin
 * autorización: el de lista, el de la unidad suelta y el de sus ofertas activas.
 */
export function minAllowedUnitPrice(p: PricedProduct, offers: ActiveOffer[]): number {
  const bases = [Number(p.sale_price) || 0];
  const perPackage = Number(p.units_per_package) || 1;
  if (p.sell_by_unit && perPackage > 1) {
    bases.push(Number(p.price_per_unit) || (Number(p.sale_price) || 0) / perPackage);
  }
  const candidates = [...bases];
  for (const base of bases) {
    for (const o of offers) {
      if (o.discount_percentage) candidates.push(base * (1 - Number(o.discount_percentage) / 100));
      if (o.discount_amount) candidates.push(base - Number(o.discount_amount));
    }
  }
  return Math.max(0, Math.min(...candidates));
}
