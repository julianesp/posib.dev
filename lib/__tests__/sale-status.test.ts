import { countedSales, isVoidedSale, saleHoldsStock, saleStatusLabel } from '../sale-status';

describe('sale-status', () => {
  it('una venta del local tiene el stock descontado, también la fiada', () => {
    expect(saleHoldsStock({ sale_number: 'VTA-20261231-000001', status: 'completada' })).toBe(true);
    expect(saleHoldsStock({ sale_number: 'VTA-20261231-000002', status: 'pendiente' })).toBe(true);
  });

  it('un pedido web solo descuenta stock cuando se confirmó el pago', () => {
    expect(saleHoldsStock({ sale_number: 'WEB-20261231-000001', status: 'pendiente' })).toBe(false);
    expect(saleHoldsStock({ sale_number: 'WEB-20261231-000002', status: 'completada' })).toBe(true);
  });

  it('una venta anulada ya devolvió todo', () => {
    expect(saleHoldsStock({ sale_number: 'VTA-20261231-000003', status: 'cancelada' })).toBe(false);
    expect(saleHoldsStock({ sale_number: 'WEB-20261231-000003', status: 'cancelada' })).toBe(false);
    expect(isVoidedSale({ status: 'cancelada' })).toBe(true);
  });

  it('muestra "anulada" en vez de "cancelada"', () => {
    expect(saleStatusLabel('cancelada')).toBe('anulada');
    expect(saleStatusLabel('completada')).toBe('completada');
  });

  it('los totales no cuentan las anuladas', () => {
    const sales = [
      { status: 'completada', total: 1000 },
      { status: 'cancelada', total: 5000 },
      { status: 'pendiente', total: 2000 },
    ];
    expect(countedSales(sales).map((s) => s.total)).toEqual([1000, 2000]);
  });
});
