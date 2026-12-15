import { DENOMINATIONS, changeOptions, changeSpoken, optionChosenSpoken, pieceSpoken, quickPayments, splitChange, sumReceived } from '../cash-change';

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

  it('ya no usa la moneda de $50', () => {
    expect(DENOMINATIONS.map((d) => d.value)).not.toContain(50);
    expect(changeOptions(150).flatMap((o) => o.pieces.map((p) => p.value))).not.toContain(50);
  });

  it('lo que no alcanza a $100 se avisa aparte', () => {
    expect(splitChange(2690)).toEqual({ givable: 2600, leftover: 90 });
    expect(changeOptions(2690)[0].pieces.reduce((s, p) => s + p.value * p.count, 0)).toBe(2600);
    expect(changeOptions(50)).toEqual([]);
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

describe('la ayuda del cambio dicha en voz alta', () => {
  it('dice cuánto le dieron, cuánto devolver y con qué billetes', () => {
    expect(changeSpoken(60000, 70000)).toBe(
      'Le dieron 70.000 pesos. Devuelva 10.000 pesos. Puede dar un billete de 10.000.',
    );
  });

  it('nombra varios billetes y monedas como se dirían', () => {
    expect(changeSpoken(7500, 20000)).toBe(
      'Le dieron 20.000 pesos. Devuelva 12.500 pesos. Puede dar un billete de 10.000, un billete de 2.000 y una moneda de 500.',
    );
    expect(pieceSpoken({ value: 500, kind: 'moneda', count: 3 })).toBe('tres monedas de 500');
    expect(pieceSpoken({ value: 5000, kind: 'billete', count: 2 })).toBe('dos billetes de 5.000');
  });

  it('dice en voz alta la forma que se elija', () => {
    const [, segunda] = changeOptions(10000);
    expect(optionChosenSpoken(segunda)).toBe('Devuelva dos billetes de 5.000.');
  });

  it('avisa si falta plata o si pagó exacto', () => {
    expect(changeSpoken(15000, 10000)).toBe('Le dieron 10.000 pesos. Faltan 5.000 pesos.');
    expect(changeSpoken(10000, 10000)).toBe('Le dieron 10.000 pesos. Pagó exacto. No hay que devolver.');
    expect(changeSpoken(10000, 0)).toBe('');
  });

  it('avisa lo que no se puede dar en monedas', () => {
    expect(changeSpoken(7310, 10000)).toContain('Los últimos 90 pesos no se pueden dar en monedas.');
  });
});
