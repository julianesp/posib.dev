// Ayuda para dar el cambio en efectivo (pensada para tenderos mayores a los
// que se les dificulta sumar y restar). El tendero toca los billetes que le
// entrega el cliente y el sistema muestra cuánto devolver y varias formas de
// darlo con los billetes y monedas de Colombia.

export type CashKind = 'billete' | 'moneda';

export interface Denomination {
  value: number;
  kind: CashKind;
}

/** Billetes y monedas en circulación en Colombia (de mayor a menor). */
export const DENOMINATIONS: Denomination[] = [
  { value: 100000, kind: 'billete' },
  { value: 50000, kind: 'billete' },
  { value: 20000, kind: 'billete' },
  { value: 10000, kind: 'billete' },
  { value: 5000, kind: 'billete' },
  { value: 2000, kind: 'billete' },
  { value: 1000, kind: 'moneda' },
  { value: 500, kind: 'moneda' },
  { value: 200, kind: 'moneda' },
  { value: 100, kind: 'moneda' },
];

/** La moneda de $50 ya casi no se usa: el cambio se da desde $100. */
export const SMALLEST = 100;

export interface ChangePiece {
  value: number;
  kind: CashKind;
  count: number;
}

export interface ChangeOption {
  pieces: ChangePiece[];
  /** Cantidad total de billetes y monedas. */
  total: number;
}

function kindOf(value: number): CashKind {
  return DENOMINATIONS.find((d) => d.value === value)?.kind ?? 'moneda';
}

/** Suma de lo que entregó el cliente. */
export function sumReceived(received: number[]): number {
  return received.reduce((s, v) => s + v, 0);
}

/**
 * Cambio que se puede dar con monedas: lo que no alcanza a $100 no se puede
 * devolver (ej. cambio $2.690 → se dan $2.600 y quedan $90 sueltos).
 */
export function splitChange(change: number): { givable: number; leftover: number } {
  if (!(change > 0)) return { givable: 0, leftover: 0 };
  const rounded = Math.round(change);
  const givable = Math.floor(rounded / SMALLEST) * SMALLEST;
  return { givable, leftover: rounded - givable };
}

/** Forma "voraz": siempre el billete más grande posible, usando solo `allowed`. */
function greedy(amount: number, allowed: number[]): ChangeOption | null {
  let rest = amount;
  const pieces: ChangePiece[] = [];
  for (const value of allowed) {
    const count = Math.floor(rest / value);
    if (count > 0) {
      pieces.push({ value, kind: kindOf(value), count });
      rest -= count * value;
    }
  }
  if (rest !== 0) return null;
  return { pieces, total: pieces.reduce((s, p) => s + p.count, 0) };
}

const key = (o: ChangeOption) => o.pieces.map((p) => `${p.value}x${p.count}`).join('|');

/**
 * Hasta `max` formas distintas de dar el cambio, de la que usa menos piezas a
 * las alternativas por si no tiene ese billete: se va quitando el billete más
 * grande que usa la forma anterior (ej. $7.000 → 5.000+2.000 · 2.000×3+1.000
 * · 1.000×7). Nunca usa un billete igual o mayor que el que le dieron si el
 * cambio cabe en uno menor, porque no tiene sentido.
 */
export function changeOptions(change: number, max = 3): ChangeOption[] {
  const { givable } = splitChange(change);
  if (givable <= 0) return [];
  let allowed = DENOMINATIONS.map((d) => d.value).filter((v) => v <= givable);
  const options: ChangeOption[] = [];
  const seen = new Set<string>();
  while (allowed.length > 0 && options.length < max) {
    const opt = greedy(givable, allowed);
    if (!opt) break;
    // Alternativas con demasiadas piezas no ayudan (ej. 40 monedas).
    if (options.length > 0 && opt.total > 15) break;
    const k = key(opt);
    if (!seen.has(k)) {
      seen.add(k);
      options.push(opt);
    }
    // Siguiente forma: sin el billete más grande que usó esta.
    const biggest = opt.pieces[0].value;
    allowed = allowed.filter((v) => v < biggest);
  }
  return options;
}

/** Billetes que tiene sentido ofrecer como "con cuánto paga" (atajos). */
export function quickPayments(total: number): number[] {
  const bills = [2000, 5000, 10000, 20000, 50000, 100000];
  const out = new Set<number>();
  for (const b of bills) {
    if (b >= total) out.add(b);
    const rounded = Math.ceil(total / b) * b;
    if (rounded >= total && rounded <= 200000) out.add(rounded);
  }
  return [...out].filter((v) => v > total).sort((a, b) => a - b).slice(0, 4);
}

// ---------------------------------------------------------------------------
// Voz: la misma ayuda dicha en palabras, para quien no sabe leer.
// ---------------------------------------------------------------------------

/** "13.000 pesos": los números con punto los lee bien la voz del navegador. */
export function pesosSpoken(amount: number): string {
  return `${Math.round(amount).toLocaleString('es-CO')} pesos`;
}

const COUNT_WORDS = [
  '', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez',
  'once', 'doce', 'trece', 'catorce', 'quince',
];

/** "un billete de 10.000", "tres monedas de 500". */
export function pieceSpoken(p: ChangePiece): string {
  const n = p.count;
  const many = n > 1;
  const word = COUNT_WORDS[n] ?? String(n);
  const count = n === 1 && p.kind === 'moneda' ? 'una' : word;
  const noun = p.kind === 'billete' ? (many ? 'billetes' : 'billete') : many ? 'monedas' : 'moneda';
  return `${count} ${noun} de ${Math.round(p.value).toLocaleString('es-CO')}`;
}

/** "un billete de 5.000 y dos monedas de 500". */
export function optionSpoken(option: ChangeOption): string {
  const parts = option.pieces.map(pieceSpoken);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

/** Lo que dice la voz al elegir una forma de devolver: "Devuelva dos billetes de 5.000." */
export function optionChosenSpoken(option: ChangeOption): string {
  return `Devuelva ${optionSpoken(option)}.`;
}

/** Lo que dice la voz cuando ya se tocaron los billetes que entregó el cliente. */
export function changeSpoken(total: number, paid: number): string {
  if (!(paid > 0)) return '';
  const change = paid - total;
  const heard = `Le dieron ${pesosSpoken(paid)}.`;
  if (change < 0) return `${heard} Faltan ${pesosSpoken(-change)}.`;
  if (change === 0) return `${heard} Pagó exacto. No hay que devolver.`;
  const [easiest] = changeOptions(change);
  const { leftover } = splitChange(change);
  let text = `${heard} Devuelva ${pesosSpoken(change)}.`;
  if (easiest) text += ` Puede dar ${optionSpoken(easiest)}.`;
  if (leftover > 0) text += ` Los últimos ${pesosSpoken(leftover)} no se pueden dar en monedas.`;
  return text;
}
