/**
 * La presentación del logo (se arma + "Sibundoy" → "posib") se ve una sola vez
 * por carga de la página. Al volver al inicio o entrar al dashboard navegando
 * dentro de la app, ya no se repite. La variable vive en el módulo, así que se
 * reinicia solo con una carga completa (abrir la app, recargar).
 */
let played = false;

/** ¿Ya se mostró la presentación en esta carga? */
export function introPlayed(): boolean {
  return played;
}

/** Marca la presentación como vista (llamar en un useEffect, no al renderizar). */
export function markIntroPlayed(): void {
  played = true;
}
