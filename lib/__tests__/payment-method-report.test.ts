import {
  NO_METHOD,
  buildPaymentMethodReport,
  methodLabel,
  normalizeMethod,
  periodStart,
} from '../payment-method-report';

describe('buildPaymentMethodReport', () => {
  it('suma efectivo y Nequi por separado, con número de ventas', () => {
    const r = buildPaymentMethodReport([
      { total: 10000, payment_method: 'efectivo' },
      { total: 5000, payment_method: 'efectivo' },
      { total: 8000, payment_method: 'nequi' },
    ]);
    const efectivo = r.rows.find((x) => x.method === 'efectivo')!;
    const nequi = r.rows.find((x) => x.method === 'nequi')!;
    expect(efectivo).toMatchObject({ salesCount: 2, salesTotal: 15000, total: 15000 });
    expect(nequi).toMatchObject({ salesCount: 1, salesTotal: 8000, total: 8000 });
    expect(r.receivedTotal).toBe(23000);
    expect(r.soldTotal).toBe(23000);
    expect(r.soldCount).toBe(3);
    expect(efectivo.share).toBeCloseTo(15000 / 23000);
  });

  it('muestra efectivo y Nequi aunque no haya ventas', () => {
    const r = buildPaymentMethodReport([]);
    expect(r.rows.map((x) => x.method)).toEqual(['efectivo', 'nequi']);
    expect(r.rows.every((x) => x.total === 0 && x.share === 0)).toBe(true);
    expect(r.receivedTotal).toBe(0);
  });

  it('el fiado va aparte y no cuenta como dinero recibido', () => {
    const r = buildPaymentMethodReport([
      { total: 20000, payment_method: 'efectivo' },
      { total: 50000, payment_method: 'credito' },
    ]);
    expect(r.credit).toEqual({ count: 1, total: 50000 });
    expect(r.receivedTotal).toBe(20000);
    expect(r.soldTotal).toBe(70000);
    expect(r.rows.some((x) => x.method === 'credito')).toBe(false);
  });

  it('los abonos a deudas suman en su medio', () => {
    const r = buildPaymentMethodReport(
      [{ total: 10000, payment_method: 'efectivo' }],
      [
        { amount: 20000, payment_method: 'efectivo' },
        { amount: 15000, payment_method: 'nequi' },
        { amount: 5000, payment_method: 'transferencia' },
      ]
    );
    expect(r.rows.find((x) => x.method === 'efectivo')).toMatchObject({
      salesCount: 1,
      salesTotal: 10000,
      paymentsCount: 1,
      paymentsTotal: 20000,
      total: 30000,
    });
    expect(r.rows.find((x) => x.method === 'nequi')).toMatchObject({ paymentsTotal: 15000, total: 15000 });
    expect(r.rows.find((x) => x.method === 'transferencia')).toMatchObject({ total: 5000 });
    expect(r.receivedTotal).toBe(50000);
    // Lo vendido no cambia con los abonos.
    expect(r.soldTotal).toBe(10000);
  });

  it('no cuenta ventas anuladas', () => {
    const r = buildPaymentMethodReport([
      { total: 10000, payment_method: 'efectivo' },
      { total: 99000, payment_method: 'efectivo', status: 'cancelada' },
    ]);
    expect(r.cancelledCount).toBe(1);
    expect(r.soldTotal).toBe(10000);
    expect(r.rows[0].salesCount).toBe(1);
  });

  it('agrupa ventas sin medio y medios desconocidos', () => {
    const r = buildPaymentMethodReport([
      { total: 1000, payment_method: null },
      { total: 2000, payment_method: '' },
      { total: 3000, payment_method: 'Daviplata' },
      { total: 4000, payment_method: 'bono' },
    ]);
    expect(r.rows.map((x) => x.method)).toEqual(['efectivo', 'nequi', 'daviplata', 'bono', NO_METHOD]);
    expect(r.rows.find((x) => x.method === NO_METHOD)).toMatchObject({ salesCount: 2, total: 3000 });
    expect(r.rows.find((x) => x.method === 'bono')!.label).toBe('Bono');
  });

  it('ignora montos inválidos sin romper los totales', () => {
    const r = buildPaymentMethodReport(
      [{ total: Number('x'), payment_method: 'efectivo' }, { total: 2500, payment_method: 'nequi' }],
      [{ amount: 0, payment_method: 'efectivo' }]
    );
    expect(r.receivedTotal).toBe(2500);
    expect(r.rows[0].paymentsCount).toBe(0);
  });
});

describe('normalizeMethod / methodLabel', () => {
  it('normaliza mayúsculas, tildes y vacíos', () => {
    expect(normalizeMethod(' NEQUI ')).toBe('nequi');
    expect(normalizeMethod('Crédito')).toBe('credito');
    expect(normalizeMethod('Fiado')).toBe('credito');
    expect(normalizeMethod(undefined)).toBe(NO_METHOD);
    expect(methodLabel('efectivo')).toBe('Efectivo');
    expect(methodLabel(NO_METHOD)).toBe('Sin medio registrado');
  });
});

describe('periodStart', () => {
  const now = new Date(2026, 11, 26, 15, 30);
  it('hoy empieza a medianoche', () => {
    expect(periodStart('today', now)).toEqual(new Date(2026, 11, 26, 0, 0, 0, 0));
  });
  it('semana y mes cuentan hacia atrás', () => {
    expect(periodStart('week', now)).toEqual(new Date(2026, 11, 19, 15, 30));
    expect(periodStart('month', now)).toEqual(new Date(2026, 10, 26, 15, 30));
  });
  it('todas no tiene límite', () => {
    expect(periodStart('all', now)).toBeNull();
  });
});
