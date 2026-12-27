/**
 * Último lector de código de barras usado en Punto de venta, guardado POR
 * DISPOSITIVO en localStorage (no se sincroniza entre equipos): el computador
 * de la caja suele tener lector USB y el celular usa la cámara, así que cada
 * uno recuerda el suyo.
 *
 * Se guarda cuando el lector LEE un código (no al tocar el botón), para que
 * abrir la cámara por error y cerrarla no cambie la preferencia. Al entrar a
 * Punto de venta se abre solo el último lector que leyó algo.
 */

export type PosScanner = 'usb' | 'camera';

export const LAST_SCANNER_KEY = 'pos_last_scanner';

/** Último lector usado en este dispositivo, o null si nunca se ha usado. */
export function getLastScanner(): PosScanner | null {
  if (typeof window === 'undefined') return null;
  try {
    const value = localStorage.getItem(LAST_SCANNER_KEY);
    return value === 'usb' || value === 'camera' ? value : null;
  } catch {
    return null;
  }
}

/** Recuerda el lector que acaba de leer un código en este dispositivo. */
export function setLastScanner(scanner: PosScanner): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(LAST_SCANNER_KEY) !== scanner) {
      localStorage.setItem(LAST_SCANNER_KEY, scanner);
    }
  } catch {
    // Sin almacenamiento disponible: el lector no se recuerda.
  }
}
