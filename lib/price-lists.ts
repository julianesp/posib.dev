/**
 * Listas de precios.
 *
 * - Lista 1: el precio de venta de siempre (local, en la caja).
 * - Lista 2: "por fuera" y tienda online. Es el precio online de
 *   lib/online-price.ts: el precio propio del producto (online_price) o el
 *   precio de venta + el aumento de la tienda (store_online_markup).
 *
 * La tienda online siempre cobra la Lista 2. En Punto de venta el tendero elige
 * con cuál vende (por defecto la Lista 1) y la venta guarda cuál usó.
 */
import { onlinePrice } from "./online-price";

export type PriceList = 1 | 2;

export const PRICE_LISTS: Record<PriceList, { name: string; short: string; detail: string }> = {
  1: { name: "Lista 1", short: "Local", detail: "Precio de venta del local" },
  2: { name: "Lista 2", short: "Por fuera", detail: "Por fuera y tienda online" },
};

/** Redondeo del precio por unidad suelta en la Lista 2 (huevo, gaseosa suelta). */
const UNIT_ROUNDING = 50;

/**
 * Las listas existen cuando la base ya tiene la migración 049: el perfil trae
 * store_online_markup (aunque sea 0). Antes de eso no se muestra nada.
 */
export function priceListsEnabled(profile: unknown): boolean {
  return !!profile && typeof profile === "object" && "store_online_markup" in profile;
}

/** Valor guardado en la venta: 2 o, en cualquier otro caso, 1. */
export function normalizePriceList(value: unknown): PriceList {
  return Number(value) === 2 ? 2 : 1;
}

interface PricedProduct {
  sale_price: number;
  online_price?: number | null;
  price_per_unit?: number | null;
  units_per_package?: number | null;
  /** Precios de la Lista 1, guardados cuando el producto lleva los de la Lista 2. */
  list1_sale_price?: number;
  list1_price_per_unit?: number | null;
}

/**
 * El producto con los precios de esa lista (sale_price y, si tiene,
 * price_per_unit). Se puede llamar sobre un producto que ya trae los precios de
 * una lista: siempre parte de los de la Lista 1 (no suma el aumento dos veces).
 */
export function productForPriceList<P extends PricedProduct>(product: P, list: PriceList, markup: number): P {
  const hasList1 = product.list1_sale_price !== undefined;
  const base = Number(hasList1 ? product.list1_sale_price : product.sale_price) || 0;
  const baseUnit = hasList1 ? product.list1_price_per_unit : product.price_per_unit;
  const list1 = (): P => {
    if (!hasList1) return product;
    const { list1_sale_price: _s, list1_price_per_unit: _u, ...rest } = product;
    return { ...rest, sale_price: base, price_per_unit: baseUnit } as P;
  };

  if (list === 1) return list1();
  const list2 = onlinePrice(base, markup, product.online_price);
  if (list2 === base) return list1();

  const next: PricedProduct = { ...product, sale_price: list2, list1_sale_price: base, list1_price_per_unit: baseUnit };
  const ownUnit = Number(baseUnit) || 0;
  if (ownUnit > 0 && base > 0) {
    // Unidad suelta con precio propio: sube en la misma proporción que el paquete.
    const scaled = Math.round((ownUnit * list2) / base / UNIT_ROUNDING) * UNIT_ROUNDING;
    next.price_per_unit = Math.max(scaled, ownUnit);
  }
  return next as P;
}

/** Precio de una unidad suelta (precio propio o paquete ÷ unidades). */
export function unitPriceOf(product: PricedProduct): number {
  return Number(product.price_per_unit) || (Number(product.sale_price) || 0) / (Number(product.units_per_package) || 1);
}

interface RepriceableLine<P> {
  product: P;
  isUnitSale?: boolean;
  effectivePrice?: number;
  hasOffer?: boolean;
  originalPrice?: number;
}

/**
 * Cambia una línea del carrito de una lista a otra. `source` es el producto tal
 * como está guardado (precios de la Lista 1); sin él la línea queda igual. Una
 * línea con un precio escrito a mano (venta rápida) tampoco se toca.
 */
export function repriceCartLine<P extends PricedProduct & { stock?: number }, L extends RepriceableLine<P>>(
  line: L,
  source: P | undefined,
  from: PriceList,
  to: PriceList,
  markup: number,
  applyOffer: (product: P) => P = (p) => p
): L {
  if (!source || from === to) return line;
  const before = productForPriceList(source, from, markup);
  const after = productForPriceList(source, to, markup);
  const priceIn = (p: P) => (line.isUnitSale ? unitPriceOf(p) : Number(p.sale_price) || 0);

  if (line.effectivePrice !== undefined && Math.abs(line.effectivePrice - priceIn(before)) > 0.5) {
    return line;
  }

  const product = line.hasOffer ? applyOffer(after) : after;
  return {
    ...line,
    product: line.product.stock === undefined ? product : { ...product, stock: line.product.stock },
    originalPrice: line.hasOffer ? after.sale_price : line.originalPrice,
    effectivePrice: priceIn(after),
  } as L;
}
