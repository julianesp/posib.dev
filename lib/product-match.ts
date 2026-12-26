/**
 * Reconocer si un renglón de una factura de proveedor es un producto que la
 * tienda ya tiene, aunque el proveedor lo escriba distinto.
 *
 * Ejemplo real: la factura dice "3D 1K" y en la tienda está "3D 1KILO" (con su
 * código de barras). Sin esto se creaba un producto nuevo y el stock quedaba
 * partido en dos.
 *
 * Orden de búsqueda:
 *  1. Código de barras igual → es ese (seguro).
 *  2. Nombre que el tendero ya unió antes con un producto (alias) → es ese.
 *  3. Mismo nombre "canónico": sin tildes ni mayúsculas, palabras en cualquier
 *     orden y la presentación en la misma unidad ("1K" = "1 KILO" = "1000 GR",
 *     "1 LT" = "1000 ML") → es ese, si solo hay uno así.
 *  4. Nombre parecido (palabras casi iguales y misma presentación) → se le
 *     pregunta al tendero "¿Es este producto?".
 *
 * Dos presentaciones distintas nunca se confunden: "3D 125 GR" no se parece a
 * "3D 1K", ni un producto con otro código de barras.
 */

export interface MatchableProduct {
  id: string;
  name: string;
  barcode?: string | null;
}

export interface ProductSignature {
  /** Palabras (sin tamaños), ya normalizadas. */
  words: string[];
  /** Presentaciones en unidad base: "1000g", "500ml", "12und", "1lb". */
  sizes: string[];
  /** Clave canónica: palabras y tamaños ordenados. Igual clave = mismo nombre. */
  key: string;
}

export interface MatchCandidate<P extends MatchableProduct = MatchableProduct> {
  product: P;
  /** 0 a 1. 1 = mismo nombre canónico. */
  score: number;
}

export type MatchReason = 'barcode' | 'alias' | 'name';

export interface MatchResult<P extends MatchableProduct = MatchableProduct> {
  /** Producto que con seguridad es el mismo (se suma sin preguntar). */
  sure?: P;
  reason?: MatchReason;
  /** Productos parecidos (mejor primero) para preguntar si no hay uno seguro. */
  candidates: MatchCandidate<P>[];
}

/** Desde este puntaje un producto se ofrece como "¿Es este producto?". */
export const CANDIDATE_MIN_SCORE = 0.6;
const MAX_CANDIDATES = 3;

// Unidad → [unidad base, factor]
const UNITS: Record<string, [string, number]> = {};
const addUnit = (names: string[], base: string, factor: number) => {
  for (const n of names) UNITS[n] = [base, factor];
};
addUnit(['k', 'kg', 'kgs', 'kl', 'klg', 'kilo', 'kilos', 'kilogramo', 'kilogramos'], 'g', 1000);
addUnit(['g', 'gr', 'grs', 'grm', 'grms', 'gm', 'gms', 'gramo', 'gramos'], 'g', 1);
addUnit(['mg'], 'mg', 1);
addUnit(['l', 'lt', 'lts', 'ltr', 'ltrs', 'litro', 'litros'], 'ml', 1000);
addUnit(['ml', 'mls', 'cc', 'cm3'], 'ml', 1);
addUnit(['lb', 'lbs', 'libra', 'libras'], 'lb', 1);
addUnit(['oz', 'onz', 'onza', 'onzas'], 'oz', 1);
addUnit(['und', 'unds', 'un', 'uni', 'unid', 'unids', 'unidad', 'unidades', 'u', 'uds', 'ud'], 'und', 1);

// Palabras que no ayudan a distinguir un producto.
const STOPWORDS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'x', 'por', 'con', 'y', 'en', 'a']);

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Minúsculas, sin tildes, números separados de las letras. */
function cleanText(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      // "1.000" / "1,000" (miles) → "1000"; "1,5" → "1.5"
      .replace(/(\d)[.,](\d{3})(?!\d)/g, '$1$2')
      .replace(/(\d),(\d)/g, '$1.$2')
      .replace(/[^a-z0-9.]+/g, ' ')
      .replace(/(^|\s)\.+|\.+(?=\s|$)/g, ' ')
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

export function productSignature(name: string): ProductSignature {
  const tokens = cleanText(name || '').split(' ').filter(Boolean);
  const words: string[] = [];
  const sizes: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1];
    if (/^\d+(\.\d+)?$/.test(tok) && next && UNITS[next]) {
      const [base, factor] = UNITS[next];
      sizes.push(`${round(Number(tok) * factor)}${base}`);
      i++;
      continue;
    }
    if (STOPWORDS.has(tok)) continue;
    // Una unidad suelta ("KILO" sin número) se trata como 1 de esa unidad.
    if (UNITS[tok] && tok.length > 1 && !/^(un|uni|uds|ud)$/.test(tok)) {
      const [base, factor] = UNITS[tok];
      sizes.push(`${round(factor)}${base}`);
      continue;
    }
    words.push(tok.replace(/\.+/g, ''));
  }
  const key = [...words.filter(Boolean).sort(), ...[...sizes].sort()].join(' ');
  return { words: words.filter(Boolean), sizes, key };
}

/** Clave para comparar nombres: igual clave = mismo producto. */
export function productMatchKey(name: string): string {
  return productSignature(name).key;
}

function levenshteinAtMost1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** 1 = misma palabra; 0,75 = abreviada o con un error de tipeo; 0 = distinta. */
function wordSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const numeric = /^\d/;
  if (numeric.test(a) || numeric.test(b)) return 0; // los números deben ser iguales
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (short.length >= 3 && long.startsWith(short)) return 0.75; // "liq" = "liquido"
  if (short.length >= 5 && levenshteinAtMost1(a, b)) return 0.75; // errores de tipeo
  return 0;
}

/** Parecido entre dos nombres, de 0 a 1. Presentaciones distintas = 0. */
export function signatureSimilarity(a: ProductSignature, b: ProductSignature): number {
  if (!a.key || !b.key) return 0;
  if (a.key === b.key) return 1;
  const sizesA = [...a.sizes].sort().join(' ');
  const sizesB = [...b.sizes].sort().join(' ');
  if (sizesA && sizesB && sizesA !== sizesB) return 0;
  if (a.words.length === 0 || b.words.length === 0) return 0;

  const used = new Set<number>();
  let matches = 0;
  for (const w of a.words) {
    let best = -1;
    let bestSim = 0;
    b.words.forEach((x, k) => {
      if (used.has(k)) return;
      const sim = wordSimilarity(w, x);
      if (sim > bestSim) {
        bestSim = sim;
        best = k;
      }
    });
    if (best >= 0) {
      used.add(best);
      matches += bestSim;
    }
  }
  let score = (2 * matches) / (a.words.length + b.words.length);
  // Uno dice la presentación y el otro no: puede ser, pero con menos certeza.
  if (sizesA !== sizesB) score *= 0.85;
  // 1 queda solo para el mismo nombre canónico (ver arriba).
  return Math.min(0.99, Math.round(score * 1000) / 1000);
}

const cleanBarcode = (code?: string | null) => (code ? String(code).trim() : '');

export interface ProductIndex<P extends MatchableProduct> {
  products: P[];
  signatures: ProductSignature[];
  byBarcode: Map<string, P>;
  byKey: Map<string, P[]>;
  byId: Map<string, P>;
}

/** Prepara la lista de productos una sola vez (se usa en cada renglón). */
export function buildProductIndex<P extends MatchableProduct>(products: P[]): ProductIndex<P> {
  const signatures = products.map((p) => productSignature(p.name));
  const byBarcode = new Map<string, P>();
  const byKey = new Map<string, P[]>();
  const byId = new Map<string, P>();
  products.forEach((p, i) => {
    byId.set(p.id, p);
    const code = cleanBarcode(p.barcode);
    if (code && !byBarcode.has(code)) byBarcode.set(code, p);
    const key = signatures[i].key;
    if (key) byKey.set(key, [...(byKey.get(key) || []), p]);
  });
  return { products, signatures, byBarcode, byKey, byId };
}

/**
 * Busca el producto de la tienda que corresponde a un renglón de factura.
 * `aliases`: clave canónica del nombre en la factura → id del producto que el
 * tendero eligió antes para ese nombre.
 */
export function findProductMatch<P extends MatchableProduct>(
  index: ProductIndex<P>,
  row: { name: string; barcode?: string | null },
  aliases?: Record<string, string>,
): MatchResult<P> {
  const code = cleanBarcode(row.barcode);
  if (code) {
    const p = index.byBarcode.get(code);
    if (p) return { sure: p, reason: 'barcode', candidates: [] };
  }

  const sig = productSignature(row.name);
  if (!sig.key) return { candidates: [] };

  const aliasId = aliases?.[sig.key];
  const aliasProduct = aliasId ? index.byId.get(aliasId) : undefined;
  // Con otro código de barras (EAN/UPC) ya no es ese producto. Un código corto
  // suele ser la referencia interna del proveedor: ese no descarta nada.
  const isRetailCode = /^\d{8}$|^\d{12,14}$/.test(code);
  const barcodeConflict = (p: P) =>
    Boolean(isRetailCode && cleanBarcode(p.barcode) && cleanBarcode(p.barcode) !== code);
  if (aliasProduct && !barcodeConflict(aliasProduct)) {
    return { sure: aliasProduct, reason: 'alias', candidates: [] };
  }

  const scored: MatchCandidate<P>[] = [];
  index.products.forEach((p, i) => {
    if (barcodeConflict(p)) return;
    const score = signatureSimilarity(sig, index.signatures[i]);
    if (score >= CANDIDATE_MIN_SCORE) scored.push({ product: p, score });
  });
  scored.sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));

  const exact = scored.filter((c) => c.score === 1);
  if (exact.length === 1) return { sure: exact[0].product, reason: 'name', candidates: [] };
  return { candidates: scored.slice(0, MAX_CANDIDATES) };
}

// --- Nombres aprendidos (alias) -------------------------------------------
// Cuando el tendero confirma que "3D 1K" de la factura es su "3D 1KILO", se
// recuerda en este navegador para no volver a preguntar.

const ALIAS_STORAGE_KEY = 'posib_invoice_aliases';
const MAX_ALIASES = 800;

export function loadInvoiceAliases(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(ALIAS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

/** Guarda nombre de factura → producto. Si el nombre es igual al del producto, no hace falta. */
export function rememberInvoiceAliases(pairs: { invoiceName: string; product: MatchableProduct }[]): void {
  if (typeof window === 'undefined' || pairs.length === 0) return;
  try {
    const current = loadInvoiceAliases();
    let changed = false;
    for (const { invoiceName, product } of pairs) {
      const key = productMatchKey(invoiceName);
      if (!key || key === productMatchKey(product.name)) continue;
      delete current[key]; // al final = más reciente
      current[key] = product.id;
      changed = true;
    }
    if (!changed) return;
    const entries = Object.entries(current);
    const trimmed = Object.fromEntries(entries.slice(Math.max(0, entries.length - MAX_ALIASES)));
    window.localStorage.setItem(ALIAS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Sin espacio o en modo privado: no pasa nada, solo vuelve a preguntar.
  }
}
