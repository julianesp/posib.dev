import { normalizePriceList, priceListsEnabled, productForPriceList, repriceCartLine, unitPriceOf } from '../price-lists';

const huevos = { id: 'h', sale_price: 15000, price_per_unit: 500, units_per_package: 30, stock: 3 };
const gaseosa = { id: 'g', sale_price: 3000, stock: 10 };

describe('listas de precios', () => {
  it('la Lista 1 es el precio de venta tal cual', () => {
    expect(productForPriceList(gaseosa, 1, 10)).toBe(gaseosa);
  });

  it('la Lista 2 suma el aumento (o usa el precio propio del producto)', () => {
    expect(productForPriceList(gaseosa, 2, 10).sale_price).toBe(3300);
    expect(productForPriceList({ ...gaseosa, online_price: 3800 }, 2, 10).sale_price).toBe(3800);
    expect(productForPriceList(gaseosa, 2, 0)).toBe(gaseosa);
  });

  it('la unidad suelta con precio propio sube en la misma proporción', () => {
    const p = productForPriceList(huevos, 2, 10);
    expect(p.sale_price).toBe(16500);
    expect(p.price_per_unit).toBe(550);
    expect(unitPriceOf(productForPriceList({ id: 'x', sale_price: 12000, units_per_package: 12 }, 2, 10))).toBe(1100);
  });

  it('no suma el aumento dos veces y vuelve a la Lista 1', () => {
    const once = productForPriceList(huevos, 2, 10);
    expect(productForPriceList(once, 2, 10)).toMatchObject({ sale_price: 16500, price_per_unit: 550 });
    expect(productForPriceList(once, 1, 10)).toEqual({ ...huevos, price_per_unit: 500 });
  });

  it('cambiar de lista recalcula la línea del carrito, con su oferta', () => {
    const halfOff = (p: typeof gaseosa) => ({ ...p, sale_price: p.sale_price / 2 });
    const line = { product: halfOff(gaseosa), quantity: 2, hasOffer: true, originalPrice: 3000, effectivePrice: 3000 };
    const l2 = repriceCartLine(line, gaseosa, 1, 2, 10, halfOff);
    expect(l2).toMatchObject({ effectivePrice: 3300, originalPrice: 3300, quantity: 2 });
    expect(l2.product.sale_price).toBe(1650);
    expect(repriceCartLine(l2, gaseosa, 2, 1, 10, halfOff)).toMatchObject({ effectivePrice: 3000, originalPrice: 3000 });
  });

  it('respeta las unidades sueltas y el stock más reciente de la línea', () => {
    const line = { product: { ...huevos, stock: 1 }, quantity: 6, isUnitSale: true, effectivePrice: 500 };
    const l2 = repriceCartLine(line, huevos, 1, 2, 10);
    expect(l2.effectivePrice).toBe(550);
    expect(l2.product.stock).toBe(1);
  });

  it('un precio escrito a mano o un producto desconocido no cambian', () => {
    const typed = { product: gaseosa, quantity: 1, effectivePrice: 2000 };
    expect(repriceCartLine(typed, gaseosa, 1, 2, 10)).toBe(typed);
    const unknown = { product: gaseosa, quantity: 1, effectivePrice: 3000 };
    expect(repriceCartLine(unknown, undefined, 1, 2, 10)).toBe(unknown);
  });

  it('las listas aparecen solo cuando el perfil ya tiene la migración', () => {
    expect(priceListsEnabled({ id: 'p' })).toBe(false);
    expect(priceListsEnabled({ id: 'p', store_online_markup: 0 })).toBe(true);
    expect(priceListsEnabled(null)).toBe(false);
  });

  it('una venta solo puede ser Lista 1 o Lista 2', () => {
    expect(normalizePriceList(2)).toBe(2);
    expect(normalizePriceList('2')).toBe(2);
    expect(normalizePriceList(3)).toBe(1);
    expect(normalizePriceList(null)).toBe(1);
  });
});
