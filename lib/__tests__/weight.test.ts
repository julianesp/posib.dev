import {
  costPerUnitFromBulk,
  formatQuantity,
  formatWeight,
  isSoldByWeight,
  lineAmount,
  parseDecimalInput,
  weightForAmount,
} from '../weight';

describe('venta por peso', () => {
  it('detecta productos por peso (boolean o 1/0 de D1)', () => {
    expect(isSoldByWeight({ sold_by_weight: 1 })).toBe(true);
    expect(isSoldByWeight({ sold_by_weight: true })).toBe(true);
    expect(isSoldByWeight({ sold_by_weight: 0 })).toBe(false);
    expect(isSoldByWeight({})).toBe(false);
  });

  it('"deme $2.000" vuelve a dar exactamente $2.000', () => {
    for (const price of [3300, 4500, 1800, 7990, 12000]) {
      for (const amount of [1000, 2000, 3000, 5000]) {
        const w = weightForAmount(amount, price);
        expect(lineAmount(price, w)).toBe(amount);
      }
    }
  });

  it('lineAmount no cambia cantidades enteras', () => {
    expect(lineAmount(333.33, 3)).toBeCloseTo(999.99);
    expect(lineAmount(3300, 0.7)).toBe(2310);
  });

  it('formatea pesos para el tendero', () => {
    expect(formatWeight(1.35, 'kg')).toBe('1,35 kg');
    expect(formatWeight(0.5, 'kg')).toBe('500 g');
    expect(formatWeight(1.5, 'lb')).toBe('1,5 lb');
    expect(formatQuantity(2, { sold_by_weight: 0 })).toBe('2');
    expect(formatQuantity(0.25, { sold_by_weight: 1, weight_unit: 'kg' })).toBe('250 g');
  });

  it('lee coma o punto decimal', () => {
    expect(parseDecimalInput('1,5')).toBe(1.5);
    expect(parseDecimalInput('1.5')).toBe(1.5);
    expect(parseDecimalInput('abc')).toBeNaN();
    expect(parseDecimalInput('')).toBeNaN();
  });

  it('bulto de 50 kg a $100.000 con 5 kg dañados → $2.222 el kilo', () => {
    expect(costPerUnitFromBulk(100000, 50)).toBe(2000);
    expect(costPerUnitFromBulk(100000, 50, 5)).toBe(2222);
    expect(costPerUnitFromBulk(100000, 0)).toBe(0);
  });
});
