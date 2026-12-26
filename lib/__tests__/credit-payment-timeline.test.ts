import {
  buildCreditPaymentTimeline,
  groupPaymentsBySale,
  paidOffDate,
  parseDbDate,
  paymentMethodLabel,
} from '../credit-payment-timeline';

const sale = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  total: 8700,
  amount_paid: 0,
  amount_pending: 8700,
  payment_status: 'pendiente',
  created_at: '2026-12-26T15:00:00.000Z',
  ...over,
});

const pay = (id: string, amount: number, created_at: string | null, sale_id = 's1') => ({
  id,
  sale_id,
  amount,
  payment_method: 'efectivo',
  created_at,
});

describe('parseDbDate', () => {
  it('lee ISO con zona', () => {
    expect(parseDbDate('2026-12-26T20:44:00.000Z')?.toISOString()).toBe('2026-12-26T20:44:00.000Z');
  });

  it('lee el formato de SQLite como UTC', () => {
    expect(parseDbDate('2026-12-26 20:44:00')?.toISOString()).toBe('2026-12-26T20:44:00.000Z');
  });

  it('devuelve null si no hay fecha o no se entiende', () => {
    expect(parseDbDate(null)).toBeNull();
    expect(parseDbDate('')).toBeNull();
    expect(parseDbDate('mañana')).toBeNull();
  });
});

describe('buildCreditPaymentTimeline', () => {
  it('lista los abonos del más viejo al más nuevo', () => {
    const entries = buildCreditPaymentTimeline(
      sale({ amount_paid: 5000, amount_pending: 3700, payment_status: 'parcial' }),
      [pay('b', 3000, '2026-12-26T18:00:00Z'), pay('a', 2000, '2026-12-26T16:00:00Z')]
    );
    expect(entries.map((e) => [e.key, e.kind, e.amount])).toEqual([
      ['a', 'abono', 2000],
      ['b', 'abono', 3000],
    ]);
    expect(paidOffDate(entries)).toBeNull();
  });

  it('marca como pago total el pago que dejó la venta en cero', () => {
    const entries = buildCreditPaymentTimeline(
      sale({ amount_paid: 8700, amount_pending: 0, payment_status: 'pagado' }),
      [pay('a', 5000, '2026-12-26T16:00:00Z'), pay('b', 3700, '2026-12-28T14:30:00Z')]
    );
    expect(entries.map((e) => e.kind)).toEqual(['abono', 'pago_total']);
    expect(paidOffDate(entries)?.toISOString()).toBe('2026-12-28T14:30:00.000Z');
  });

  it('un solo pago de todo es pago total', () => {
    const entries = buildCreditPaymentTimeline(
      sale({ amount_paid: 8700, amount_pending: 0, payment_status: 'pagado' }),
      [pay('a', 8700, '2026-12-27T10:00:00Z')]
    );
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe('pago_total');
  });

  it('lo pagado al fiar (sin abono guardado) sale con la fecha de la venta', () => {
    const entries = buildCreditPaymentTimeline(
      sale({ amount_paid: 5000, amount_pending: 3700, payment_status: 'parcial' }),
      []
    );
    expect(entries).toEqual([
      expect.objectContaining({ kind: 'al_fiar', amount: 5000 }),
    ]);
    expect(entries[0].date?.toISOString()).toBe('2026-12-26T15:00:00.000Z');
  });

  it('no muestra pagos de otras ventas ni montos en cero', () => {
    const entries = buildCreditPaymentTimeline(sale({ amount_paid: 1000, amount_pending: 7700 }), [
      pay('a', 1000, '2026-12-26T16:00:00Z'),
      pay('x', 500, '2026-12-26T16:00:00Z', 'otra'),
      pay('z', 0, '2026-12-26T16:00:00Z'),
    ]);
    expect(entries.map((e) => e.key)).toEqual(['a']);
  });

  it('los pagos sin fecha van al final, sin romper la lista', () => {
    const entries = buildCreditPaymentTimeline(
      sale({ amount_paid: 3000, amount_pending: 5700, payment_status: 'parcial' }),
      [pay('sin', 1000, null), pay('con', 2000, '2026-12-26T16:00:00Z')]
    );
    expect(entries.map((e) => e.key)).toEqual(['con', 'sin']);
    expect(entries[1].date).toBeNull();
  });

  it('venta sin pagos: lista vacía', () => {
    expect(buildCreditPaymentTimeline(sale(), [])).toEqual([]);
  });
});

describe('groupPaymentsBySale', () => {
  it('agrupa por venta', () => {
    const groups = groupPaymentsBySale([pay('a', 1, null, 's1'), pay('b', 1, null, 's2'), pay('c', 1, null, 's1')]);
    expect(Object.keys(groups).sort()).toEqual(['s1', 's2']);
    expect(groups.s1.map((p) => p.id)).toEqual(['a', 'c']);
  });
});

describe('paymentMethodLabel', () => {
  it('pone el nombre bonito', () => {
    expect(paymentMethodLabel('transferencia')).toBe('Transferencia');
    expect(paymentMethodLabel('nequi')).toBe('Nequi');
    expect(paymentMethodLabel(undefined)).toBe('');
  });
});
