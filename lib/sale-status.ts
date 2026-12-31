/**
 * Estado de una venta, en un solo lugar (igual que saleHoldsStock del Worker,
 * cloudflare-migration/src/routes/sales.ts).
 *
 * - Una venta del local descuenta el stock al registrarse (también la fiada,
 *   que queda 'pendiente' hasta que la paguen).
 * - Un pedido web (WEB-…) lo descuenta solo cuando se confirma el pago.
 * - Una venta anulada ('cancelada') ya lo devolvió: sigue en el historial pero
 *   no cuenta en totales, reportes ni caja.
 */
export interface SaleStatusLike {
  sale_number: string;
  status: string;
}

export const isVoidedSale = (sale: { status: string }): boolean => sale.status === "cancelada";

export function saleHoldsStock(sale: SaleStatusLike): boolean {
  if (isVoidedSale(sale)) return false;
  if (sale.sale_number.startsWith("WEB-")) return sale.status === "completada";
  return true;
}

/** Texto del estado para el tendero: 'cancelada' se muestra como "anulada". */
export function saleStatusLabel(status: string): string {
  return status === "cancelada" ? "anulada" : status;
}

/** Ventas que cuentan en los totales (todas menos las anuladas). */
export function countedSales<T extends { status: string }>(sales: T[]): T[] {
  return sales.filter((s) => !isVoidedSale(s));
}
