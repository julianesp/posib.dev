import { formatStock, stockInUnits } from '../stock-format';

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
