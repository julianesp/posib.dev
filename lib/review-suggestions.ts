/**
 * Comentarios sugeridos para la calificación que dejan los tenderos.
 * Cambian según las estrellas elegidas y, al tocarlos, se agregan (o se
 * quitan) del comentario, que el tendero puede seguir editando.
 */

export const REVIEW_COMMENT_MAX = 500;

const GOOD = [
  "Es fácil de usar",
  "Vendo más rápido en la caja",
  "Llevo mejor el fiado de mis clientes",
  "Ahora sé cuánto gano cada día",
  "Tengo el inventario al día",
  "Lo recomiendo a otras tiendas",
];

const OK = [
  "Me sirve para el día a día",
  "Es fácil de usar",
  "Me costó un poco aprender a usarlo",
  "Le faltan algunas funciones",
  "Puede ser más rápido",
];

const BAD = [
  "Me cuesta usarlo",
  "A veces se pone lento",
  "Le faltan funciones que necesito",
  "Necesito más ayuda para aprenderlo",
  "Tuve problemas con las ventas o el inventario",
];

export function suggestionsFor(rating: number): string[] {
  if (rating >= 4) return GOOD;
  if (rating === 3) return OK;
  if (rating >= 1) return BAD;
  return [];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** La sugerencia como frase completa dentro del comentario (con su punto, si lo tiene). */
const phraseRe = (suggestion: string) =>
  new RegExp(`(^|[.!?\\n]\\s*)${escape(suggestion)}(?=[.!?\\s]|$)\\.?`, "iu");

export function hasSuggestion(comment: string, suggestion: string): boolean {
  return phraseRe(suggestion).test(comment);
}

/**
 * Agrega la sugerencia al final del comentario como una frase más, o la
 * quita si ya estaba. Lo que el tendero escribió a mano se conserva. Si no
 * cabe en el límite de caracteres, el comentario queda igual.
 */
export function toggleSuggestion(
  comment: string,
  suggestion: string,
  max = REVIEW_COMMENT_MAX
): string {
  if (hasSuggestion(comment, suggestion)) {
    return comment
      .replace(phraseRe(suggestion), "$1")
      .replace(/[ \t]{2,}/g, " ")
      .trim();
  }
  const base = comment.trimEnd();
  const sep = !base ? "" : /[.!?]$/.test(base) ? " " : ". ";
  const next = `${base}${sep}${suggestion}.`;
  return next.length > max ? comment : next;
}
