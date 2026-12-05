// Venta por peso (verdulería / fruver). Ver CLAUDE.md → "Quantities, stock and selling units".
//
// Un producto con sold_by_weight tiene el precio, el costo y el stock POR kilo o
// POR libra (weight_unit). En el carrito, la cantidad ES el peso (ej. 1.35 kg).

export type WeightUnit = 'kg' | 'lb';

export interface WeighableProduct {
  sold_by_weight?: boolean | number | null;
  weight_unit?: string | null;
}

export function isSoldByWeight(p: WeighableProduct | null | undefined): boolean {
  return !!p && !!p.sold_by_weight && p.sold_by_weight !== 0;
}

export function weightUnitOf(p: WeighableProduct | null | undefined): WeightUnit {
  return p?.weight_unit === 'lb' ? 'lb' : 'kg';
}

/** Nombre corto para mostrar: "kg" o "lb". */
export function weightUnitLabel(unit: WeightUnit): string {
  return unit === 'lb' ? 'lb' : 'kg';
}

/** Nombre largo: "kilo"/"kilos", "libra"/"libras". */
export function weightUnitName(unit: WeightUnit, amount = 1): string {
  const one = unit === 'lb' ? 'libra' : 'kilo';
  return Math.abs(amount) === 1 ? one : `${one}s`;
}

/**
 * Peso guardado con 4 decimales: así "deme $2.000" vuelve a dar exactamente
 * $2.000 al multiplicar por el precio (con 3 decimales se perdían pesos).
 */
export function roundWeight(w: number): number {
  return Math.round(w * 10000) / 10000;
}

/** Peso que corresponde a un valor en pesos ("deme $2.000 de tomate"). */
export function weightForAmount(amount: number, pricePerUnit: number): number {
  if (!(amount > 0) || !(pricePerUnit > 0)) return 0;
  return roundWeight(amount / pricePerUnit);
}

/**
 * Valor de una línea del carrito. Con cantidades enteras se deja igual que
 * siempre; con decimales (peso) se redondea al peso entero.
 */
export function lineAmount(price: number, quantity: number): number {
  const raw = price * quantity;
  return Number.isInteger(quantity) ? raw : Math.round(raw);
}

/** Número con coma decimal y hasta `max` decimales: 1.35 → "1,35"; 2 → "2". */
export function formatDecimal(n: number, max = 3): string {
  return new Intl.NumberFormat('es-CO', { maximumFractionDigits: max }).format(n);
}

/** "1,35 kg" / "500 g" (menos de un kilo se muestra en gramos) / "1,5 lb". */
export function formatWeight(w: number, unit: WeightUnit): string {
  if (unit === 'kg' && w > 0 && w < 1) return `${Math.round(w * 1000)} g`;
  return `${formatDecimal(w)} ${weightUnitLabel(unit)}`;
}

/** Cantidad de una línea de venta: peso con unidad si es por peso, si no el número. */
export function formatQuantity(quantity: number, p?: WeighableProduct | null): string {
  if (isSoldByWeight(p)) return formatWeight(quantity, weightUnitOf(p));
  return formatDecimal(quantity);
}

/** Lee "1,5" o "1.5" escrito por el tendero. NaN si no es un número. */
export function parseDecimalInput(text: string): number {
  const clean = text.trim().replace(/\s/g, '').replace(',', '.');
  if (clean === '' || !/^\d*\.?\d*$/.test(clean)) return NaN;
  return Number(clean);
}

/** Atajos de peso para tocar sin escribir. */
export function quickWeights(unit: WeightUnit): { label: string; value: number }[] {
  return unit === 'lb'
    ? [
        { label: '½ lb', value: 0.5 },
        { label: '1 lb', value: 1 },
        { label: '2 lb', value: 2 },
        { label: '3 lb', value: 3 },
        { label: '5 lb', value: 5 },
      ]
    : [
        { label: '250 g', value: 0.25 },
        { label: '½ kg', value: 0.5 },
        { label: '1 kg', value: 1 },
        { label: '2 kg', value: 2 },
        { label: '3 kg', value: 3 },
      ];
}

/** Atajos de valor ("deme $2.000 de..."). */
export const QUICK_AMOUNTS = [1000, 2000, 3000, 5000, 10000];

/** Compra por bulto: costo real por unidad descontando lo que se daña. */
export function costPerUnitFromBulk(bulkCost: number, bulkWeight: number, lossWeight = 0): number {
  const usable = bulkWeight - (lossWeight > 0 ? lossWeight : 0);
  if (!(bulkCost > 0) || !(usable > 0)) return 0;
  return Math.round(bulkCost / usable);
}
