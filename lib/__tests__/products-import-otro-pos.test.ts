import { parseSiigoProductsFile, toImportRows, unitFields } from '../siigo-products-import';

// Formato de exportación de inventario de otro POS (Clave, Unidad, Cantidad, Costo...).
const CSV = [
  'Clave,Unidad,Nombre,Cantidad,Costo,Precio,Cantidad Mínima,Precios Adicionales,Información Adicional,Categoría,Costo Promedio,,Vincular (Costo / Precio)',
  ',BULTO,ARROZ DE PRUEBA BULTO,-60.0,204000.0,208000.0,2.0,,,GRANERO,204000.0,,',
  ',CAJA,ATUN DE PRUEBA CAJA,2.5,196000.0,205000.0,2.0,,Pedir con surtidor,GRANERO,190000.0,,',
  '7702191164280,UND,GALLETA DE PRUEBA,24.0,150.0,300.0,3.0,,,DULCERIA,150.0,,',
  ',KILO,QUESO DE PRUEBA,3.5,18000.0,22000.0,1.0,,,ALIMENTOS,18000.0,,',
].join('\n');

const file = () => new File([CSV], 'inventario.csv', { type: 'text/csv' });
const opts = { addTaxToPrice: false, noInventory: false, fixThousands: false };

describe('importar inventario de otro POS (Clave/Unidad/Cantidad)', () => {
  it('lee nombre, código, existencia, costo, precio, mínimo, categoría y nota', async () => {
    const { products } = await parseSiigoProductsFile(file());
    expect(products).toHaveLength(4);
    const atun = products[1];
    expect(atun).toMatchObject({
      code: '', name: 'ATUN DE PRUEBA CAJA', balance: 2.5, cost: 196000, price1: 205000,
      minStock: 2, category: 'GRANERO', description: 'Pedir con surtidor', unit: 'CAJA',
    });
    expect(products[2].code).toBe('7702191164280');
  });

  it('avisa de las existencias negativas y las deja en 0', async () => {
    const { products, warnings } = await parseSiigoProductsFile(file());
    expect(warnings).toHaveLength(1);
    expect(warnings[0].reason).toMatch(/ARROZ DE PRUEBA BULTO.*-60.*entra con 0/);
    expect(toImportRows(products, opts)[0].stock).toBe(0);
  });

  it('la unidad se guarda como presentación (kilo no es venta por peso)', async () => {
    const rows = toImportRows((await parseSiigoProductsFile(file())).products, opts);
    expect(rows[0].package_name).toBe('bulto');
    expect(rows[2].package_name).toBeUndefined();
    expect(rows[3]).toMatchObject({ package_name: 'kilo', stock: 3.5 });
    expect(rows[3]).not.toHaveProperty('sold_by_weight');
    expect(unitFields('MEDIA PACA')).toEqual({ package_name: 'media paca' });
  });
});
