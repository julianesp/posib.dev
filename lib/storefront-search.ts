import { normalizeName } from './duplicate-helpers';

/**
 * Búsqueda de la tienda online: sin tildes ni mayúsculas ("azucar" encuentra
 * "Azúcar"), y cada palabra escrita debe aparecer en el nombre, la descripción
 * o la categoría ("arroz 500" encuentra "Arroz Diana 500 g").
 */
export function matchesStoreSearch(
  product: { name: string; description?: string | null; category_name?: string | null },
  query: string,
): boolean {
  const words = normalizeName(query).split(' ').filter(Boolean);
  if (words.length === 0) return true;
  const haystack = normalizeName(
    [product.name, product.description || '', product.category_name || ''].join(' '),
  );
  return words.every((w) => haystack.includes(w));
}
