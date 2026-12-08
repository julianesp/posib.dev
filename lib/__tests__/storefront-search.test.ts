import { matchesStoreSearch } from '../storefront-search';

const p = (name: string, extra: { description?: string; category_name?: string } = {}) => ({ name, ...extra });

describe('búsqueda de la tienda online', () => {
  it('no distingue tildes ni mayúsculas', () => {
    expect(matchesStoreSearch(p('Azúcar Manuelita 1kg'), 'azucar')).toBe(true);
    expect(matchesStoreSearch(p('cafe sello rojo'), 'CAFÉ')).toBe(true);
  });

  it('cada palabra debe aparecer, en cualquier orden', () => {
    expect(matchesStoreSearch(p('Arroz Diana 500 g'), 'diana arroz')).toBe(true);
    expect(matchesStoreSearch(p('Arroz Diana 500 g'), 'arroz roa')).toBe(false);
  });

  it('busca también en la descripción y la categoría, y separa "500g"', () => {
    expect(matchesStoreSearch(p('Jabón Rey', { category_name: 'Aseo' }), 'aseo')).toBe(true);
    expect(matchesStoreSearch(p('Leche entera', { description: 'Bolsa de 1 litro' }), 'litro')).toBe(true);
    expect(matchesStoreSearch(p('Arroz 500g'), '500 g')).toBe(true);
  });

  it('una búsqueda vacía muestra todo', () => {
    expect(matchesStoreSearch(p('Lo que sea'), '   ')).toBe(true);
  });
});
