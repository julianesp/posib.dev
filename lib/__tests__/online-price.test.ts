import { MAX_ONLINE_MARKUP, normalizeOnlineMarkup, normalizeOnlinePriceOverride, onlinePrice } from '../online-price';

describe('precio de la tienda online', () => {
  it('sin aumento cobra lo mismo que el local, sin redondear', () => {
    expect(onlinePrice(2550, 0)).toBe(2550);
    expect(onlinePrice(2550, null)).toBe(2550);
    expect(onlinePrice(2550, '')).toBe(2550);
  });

  it('suma el aumento y redondea a los $100 más cercanos', () => {
    expect(onlinePrice(10000, 10)).toBe(11000);
    expect(onlinePrice(2500, 10)).toBe(2800); // 2.750 → 2.800
    expect(onlinePrice(3200, 15)).toBe(3700); // 3.680 → 3.700
    expect(onlinePrice(4500, 8)).toBe(4900); // 4.860 → 4.900
  });

  it('nunca queda por debajo del precio del local al redondear', () => {
    expect(onlinePrice(1020, 1)).toBe(1020); // 1.030,2 → 1.000 sería menos que el local
  });

  it('el precio online propio del producto manda sobre el aumento', () => {
    expect(onlinePrice(10000, 10, 12500)).toBe(12500);
    expect(onlinePrice(10000, 10, '9900')).toBe(9900);
  });

  it('un precio propio vacío, 0 o inválido no cuenta', () => {
    for (const v of [null, undefined, '', 0, -5, 'abc']) {
      expect(normalizeOnlinePriceOverride(v)).toBeNull();
      expect(onlinePrice(10000, 10, v)).toBe(11000);
    }
  });

  it('limita el aumento entre 0 y el máximo', () => {
    expect(normalizeOnlineMarkup(-3)).toBe(0);
    expect(normalizeOnlineMarkup('abc')).toBe(0);
    expect(normalizeOnlineMarkup(500)).toBe(MAX_ONLINE_MARKUP);
    expect(normalizeOnlineMarkup('12.5')).toBe(12.5);
  });

  it('productos sin precio quedan en 0', () => {
    expect(onlinePrice(0, 20)).toBe(0);
  });
});
