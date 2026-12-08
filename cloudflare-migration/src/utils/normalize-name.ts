/**
 * Normaliza un nombre de producto para compararlo: minúsculas, sin tildes, sin
 * signos de puntuación, números separados de las letras ("350ml" = "350 ml") y
 * espacios colapsados. Así "Coca-Cola 350ml" y "coca cola 350 ml" son iguales.
 *
 * Mismo criterio que normalizeName() de lib/duplicate-helpers.ts en el front
 * (el Worker es un paquete aparte y no puede importarlo).
 */
export function normalizeProductName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}
