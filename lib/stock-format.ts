// Cómo se muestra el stock de un producto (un solo lugar).
//
// IMPORTANTE: el stock se guarda en PAQUETES para todos los productos. Si el
// producto se vende también por unidad suelta (sell_by_unit, ej. huevos de una
// cubeta de 30), cada unidad vendida descuenta 1/30 de paquete, así que el
// stock queda con decimales (ej. -3.8333 cubetas = -115 huevos). Para mostrarlo
// se pasa a unidades enteras.
//
// Los productos por peso (sold_by_weight) guardan el stock en kilos o libras,
// con decimales (1,5 kg): se muestran tal cual, nunca redondeados.

import { formatDecimal, isSoldByWeight, parseDecimalInput, roundWeight, weightUnitLabel, weightUnitOf } from './weight';

export interface StockProduct {
  stock: number;
  sell_by_unit?: boolean | number | null;
  units_per_package?: number | null;
  unit_name?: string | null;
  package_name?: string | null;
  sold_by_weight?: boolean | number | null;
  weight_unit?: string | null;
}

function sellsByUnit(p: StockProduct): boolean {
  return !!p.sell_by_unit && (p.units_per_package ?? 0) > 1;
}

/** Plural sencillo en español; en nombres de varias palabras cambia solo la primera ("Cubeta huevos" → "Cubetas huevos"). */
/** "paquete" → "paquetes", "unidad" → "unidades" (si ya está en plural, igual). */
export function plural(name: string, n: number): string {
  if (Math.abs(n) === 1) return name;
  const [first, ...rest] = name.split(' ');
  if (/s$/i.test(first)) return name;
  const pl = /[aeiouáéó]$/i.test(first) ? `${first}s` : `${first}es`;
  return [pl, ...rest].join(' ');
}

/** Stock expresado en unidades enteras (para productos que no se venden por unidad, en paquetes). */
export function stockInUnits(p: StockProduct): number {
  if (!sellsByUnit(p)) return Math.round(p.stock);
  // Math.round y no floor: -3.8333 * 30 da -114.99999999999999.
  return Math.round(p.stock * (p.units_per_package as number));
}

/**
 * Cuánto se puede vender: paquetes completos y unidades sueltas. Se cuenta desde
 * las unidades enteras: 29/30 de cubeta × 30 da 28,9999… y perdería un huevo.
 */
export function sellableStock(p: StockProduct): { packages: number; units: number } {
  const perPackage = p.units_per_package || 1;
  if (!sellsByUnit(p)) return { packages: Math.floor(p.stock), units: Math.floor(p.stock * perPackage) };
  const units = stockInUnits(p);
  return { packages: Math.floor(units / perPackage), units };
}

/**
 * Texto del stock. Venta por unidad: "115 huevos (3 cubetas + 25 huevos)";
 * negativo: "-115 huevos (-3 cubetas - 25 huevos)". Si no, el número de paquetes.
 */
export function formatStock(p: StockProduct): string {
  if (isSoldByWeight(p)) return `${formatDecimal(p.stock)} ${weightUnitLabel(weightUnitOf(p))}`;
  if (!sellsByUnit(p)) return String(Math.round(p.stock));

  const perPackage = p.units_per_package as number;
  const unitName = p.unit_name?.trim() || 'unidad';
  const packageName = p.package_name?.trim() || 'paquete';

  const total = stockInUnits(p);
  const sign = total < 0 ? '-' : '';
  const abs = Math.abs(total);
  const packages = Math.floor(abs / perPackage);
  const rest = abs % perPackage;

  const parts: string[] = [];
  if (packages > 0) parts.push(`${sign}${packages} ${plural(packageName, packages)}`);
  if (rest > 0) parts.push(`${packages > 0 ? '' : sign}${rest} ${plural(unitName, rest)}`);
  const detail = parts.join(sign ? ' - ' : ' + ');

  const head = `${total} ${plural(unitName, total)}`;
  return packages > 0 ? `${head} (${detail})` : head;
}

/**
 * Cuánto descuenta del inventario una línea del carrito, en la unidad del stock.
 * Venta por unidad suelta: unidades / unidades por paquete (6 huevos → 0,2 cubetas).
 * Por paquete o por peso: la cantidad tal cual. Se redondea para no arrastrar
 * 8,649999… (el Worker compara con un margen pequeño).
 */
export function stockQuantityOf(item: {
  quantity: number;
  isUnitSale?: boolean;
  product: { units_per_package?: number | null };
}): number {
  const perPackage = item.product.units_per_package || 1;
  const qty = item.isUnitSale ? item.quantity / perPackage : item.quantity;
  return Math.round(qty * 1e9) / 1e9;
}

/**
 * Lo que el tendero escribe en "Nuevo stock" (Inventario > Ajustar Stock).
 * Por peso acepta decimales con coma o punto (1,5 kg); los demás, enteros.
 * Vacío o inválido → 0; nunca negativo.
 */
export function parseStockInput(text: string, p: { sold_by_weight?: boolean | number | null }): number {
  if (isSoldByWeight(p)) {
    const value = parseDecimalInput(text);
    return Number.isFinite(value) ? Math.max(0, roundWeight(value)) : 0;
  }
  const value = parseInt(text, 10);
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/** Unidad con la que se cuenta el stock: "kg", "lb" o "unidades". */
export function stockUnitLabel(p: { sold_by_weight?: boolean | number | null; weight_unit?: string | null }): string {
  return isSoldByWeight(p) ? weightUnitLabel(weightUnitOf(p)) : 'unidades';
}
