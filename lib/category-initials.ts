/**
 * Iniciales de las categorías para los filtros por letra (POS, Productos y Publicidad):
 * la primera letra, y si dos categorías empiezan igual, las letras justas para
 * distinguirlas
 * ("Abarrotes" → "Ab", "Aseo" → "As"). Mayúscula inicial, resto en minúscula.
 */
export function categoryInitials(names: string[]): string[] {
  const clean = names.map((n) => n.trim());
  return clean.map((name) => {
    const lower = name.toLowerCase();
    let len = 1;
    while (
      len < name.length &&
      clean.some((o) => o !== name && o.toLowerCase().startsWith(lower.slice(0, len)))
    ) {
      len++;
    }
    const label = name.slice(0, len);
    return label.charAt(0).toUpperCase() + label.slice(1).toLowerCase();
  });
}
