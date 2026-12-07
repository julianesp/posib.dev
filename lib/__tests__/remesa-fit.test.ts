import {
  fitRemesa,
  parseRemesaJson,
  remesaCandidates,
  type RemesaProductRow,
} from '../../cloudflare-migration/src/utils/remesa';

const p = (id: string, sale_price: number, stock = 10, extra: Partial<RemesaProductRow> = {}): RemesaProductRow => ({
  id, name: id, sale_price, stock, ...extra,
});

describe('remesa con IA: ajuste de la propuesta', () => {
  it('descarta productos que no caben solos en el presupuesto o sin stock entero', () => {
    const c = remesaCandidates([p('caro', 50000), p('poco', 1000, 0.5), p('arroz', 4000)], 20000);
    expect(c.map((x) => x.id)).toEqual(['arroz']);
  });

  it('junta repetidos, respeta el stock e ignora números inventados', () => {
    const lines = fitRemesa(
      [{ n: 1, cantidad: 2 }, { n: 1, cantidad: 2 }, { n: 7, cantidad: 1 }, { n: 2, cantidad: 0 }],
      [p('huevos', 500, 3), p('sal', 1500)],
      100000,
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ id: 'huevos', quantity: 3, line_total: 1500 });
  });

  it('si se pasa del presupuesto baja cantidades antes de quitar productos', () => {
    const lines = fitRemesa(
      [{ n: 1, cantidad: 3 }, { n: 2, cantidad: 1 }],
      [p('aceite', 8000), p('sal', 1500)],
      18000,
    );
    expect(lines.map((l) => [l.id, l.quantity])).toEqual([['aceite', 2], ['sal', 1]]);
    expect(lines.reduce((s, l) => s + l.line_total, 0)).toBeLessThanOrEqual(18000);
  });

  it('aplica el descuento de oferta al total de la línea', () => {
    const [line] = fitRemesa([{ n: 1, cantidad: 2 }], [p('café', 10000, 5, { discount_percentage: 10 })], 50000);
    expect(line.line_total).toBe(18000);
  });

  it('lee el JSON aunque venga envuelto en ```json', () => {
    const r = parseRemesaJson('```json\n{"items":[{"n":"2","cantidad":1}],"nota":"ok"}\n```');
    expect(r).toEqual({ items: [{ n: 2, cantidad: 1 }], nota: 'ok' });
    expect(parseRemesaJson('no es json').items).toEqual([]);
  });
});
