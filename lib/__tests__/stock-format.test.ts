import { formatStock, parseStockInput, stockInUnits, stockQuantityOf, stockUnitLabel } from '../stock-format';

const huevos = {
  sell_by_unit: 1,
  units_per_package: 30,
  unit_name: 'Huevo ',
  package_name: 'Cubeta huevos',
};

describe('stock-format', () => {
  it('pasa el stock fraccionario (en cubetas) a huevos enteros', () => {
    expect(stockInUnits({ ...huevos, stock: -3.833333333333333 })).toBe(-115);
    expect(stockInUnits({ ...huevos, stock: 4.3 })).toBe(129);
  });

  it('muestra el desglose en cubetas y huevos', () => {
    expect(formatStock({ ...huevos, stock: 4.3 })).toBe('129 Huevos (4 Cubetas huevos + 9 Huevos)');
    expect(formatStock({ ...huevos, stock: 1 })).toBe('30 Huevos (1 Cubeta huevos)');
    expect(formatStock({ ...huevos, stock: 0.5 })).toBe('15 Huevos');
    expect(formatStock({ ...huevos, stock: 1 / 30 })).toBe('1 Huevo');
  });

  it('stock negativo (vendido sin registrar la mercancía)', () => {
    expect(formatStock({ ...huevos, stock: -3.833333333333333 })).toBe(
      '-115 Huevos (-3 Cubetas huevos - 25 Huevos)',
    );
  });

  it('productos normales: número entero de paquetes', () => {
    expect(formatStock({ stock: 24 })).toBe('24');
    expect(formatStock({ stock: 60, sell_by_unit: 0, units_per_package: 30 })).toBe('60');
  });

  it('nombres por defecto', () => {
    expect(formatStock({ stock: 2.5, sell_by_unit: true, units_per_package: 6 })).toBe(
      '15 unidades (2 paquetes + 3 unidades)',
    );
  });
});

describe('stockQuantityOf (lo que una venta descuenta del inventario)', () => {
  it('venta por unidad suelta: pasa las unidades a paquetes', () => {
    expect(stockQuantityOf({ quantity: 6, isUnitSale: true, product: { units_per_package: 30 } })).toBeCloseTo(0.2);
  });

  it('venta por paquete o por peso: la cantidad tal cual', () => {
    expect(stockQuantityOf({ quantity: 2, product: { units_per_package: 30 } })).toBe(2);
    expect(stockQuantityOf({ quantity: 1.35, product: {} })).toBe(1.35);
  });

  it('30 huevos sueltos suman una cubeta completa (sin arrastrar decimales)', () => {
    const one = stockQuantityOf({ quantity: 1, isUnitSale: true, product: { units_per_package: 30 } });
    expect(Math.abs(30 * one - 1)).toBeLessThan(1e-6);
  });
});

describe('stock de productos por peso', () => {
  const tomate = { sold_by_weight: 1, weight_unit: 'kg' };

  it('se muestra con sus decimales, sin redondear', () => {
    expect(formatStock({ ...tomate, stock: 1.5 })).toBe('1,5 kg');
    expect(formatStock({ sold_by_weight: true, weight_unit: 'lb', stock: 12.25 })).toBe('12,25 lb');
  });

  it('Ajustar Stock acepta 1,5 o 1.5 y no le quita los decimales', () => {
    expect(parseStockInput('1,5', tomate)).toBe(1.5);
    expect(parseStockInput('2.75', tomate)).toBe(2.75);
    expect(parseStockInput('0,333333', tomate)).toBe(0.3333);
    expect(parseStockInput('', tomate)).toBe(0);
    expect(parseStockInput('abc', tomate)).toBe(0);
  });

  it('los productos que no son por peso siguen siendo enteros y nunca negativos', () => {
    expect(parseStockInput('7', {})).toBe(7);
    expect(parseStockInput('7.9', {})).toBe(7);
    expect(parseStockInput('-3', {})).toBe(0);
  });

  it('dice en qué se cuenta el stock', () => {
    expect(stockUnitLabel(tomate)).toBe('kg');
    expect(stockUnitLabel({ sold_by_weight: 1, weight_unit: 'lb' })).toBe('lb');
    expect(stockUnitLabel({})).toBe('unidades');
  });
});
