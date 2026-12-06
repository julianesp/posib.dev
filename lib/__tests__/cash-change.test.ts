import { changeOptions, quickPayments, splitChange, sumReceived } from '../cash-change';

const fmt = (o: { pieces: { value: number; count: number }[] }) =>
  o.pieces.map((p) => (p.count > 1 ? `${p.value}x${p.count}` : `${p.value}`)).join(' + ');

describe('ayuda para dar el cambio', () => {
  it('suma los billetes que entregó el cliente', () => {
    expect(sumReceived([20000, 5000, 500])).toBe(25500);
  });

  it('cambio de $7.000: primero con menos piezas, luego alternativas', () => {
    const opts = changeOptions(7000).map(fmt);
    expect(opts[0]).toBe('5000 + 2000');
    expect(opts[1]).toBe('2000x3 + 1000');
    expect(opts[2]).toBe('1000x7');
  });

  it('cambio de $12.500 (pagó con $20.000 una compra de $7.500)', () => {
    const opts = changeOptions(20000 - 7500).map(fmt);
    expect(opts[0]).toBe('10000 + 2000 + 500');
    expect(opts.length).toBeGreaterThan(1);
    // Todas las formas suman exactamente el cambio
    for (const o of changeOptions(12500)) {
      expect(o.pieces.reduce((s, p) => s + p.value * p.count, 0)).toBe(12500);
    }
  });

  it('lo que no alcanza a $50 se avisa aparte', () => {
    expect(splitChange(2690)).toEqual({ givable: 2650, leftover: 40 });
    expect(changeOptions(2690)[0].pieces.reduce((s, p) => s + p.value * p.count, 0)).toBe(2650);
    expect(changeOptions(30)).toEqual([]);
    expect(changeOptions(0)).toEqual([]);
  });

  it('no ofrece formas con montones de monedas', () => {
    for (const o of changeOptions(95000)) expect(o.total).toBeLessThanOrEqual(15);
  });

  it('atajos de pago: billetes mayores que el total', () => {
    expect(quickPayments(7500)).toEqual([8000, 10000, 20000, 50000]);
    expect(quickPayments(18200)).toEqual([20000, 50000, 100000]);
  });
});
