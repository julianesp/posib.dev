/**
 * Ayuda "Registrar productos" (components/dashboard/first-products-help.tsx):
 * sale una vez por sesión del navegador mientras la tienda no tenga productos.
 * La presentación de bienvenida no sale en la misma sesión para no encimar avisos.
 */

const SESSION_KEY = "posib:primeros-productos-vista";

export function wasFirstProductsHelpShown(): boolean {
  try {
    return sessionStorage.getItem(SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function markFirstProductsHelpShown() {
  try {
    sessionStorage.setItem(SESSION_KEY, "1");
  } catch {
    /* sin almacenamiento: puede volver a salir al recargar */
  }
}

/*
 * Orden de los avisos: primero el anuncio de elegir el color
 * (new-interface-announcement.tsx) y después esta ayuda. El anuncio avisa
 * cuando terminó: lo cerró, ya tenía color o no le toca mostrarse.
 */
const ACCENT_STEP_EVENT = "posib:color-elegido";
let accentStepDone = false;

export function signalAccentStepDone() {
  if (accentStepDone) return;
  accentStepDone = true;
  window.dispatchEvent(new Event(ACCENT_STEP_EVENT));
}

/** Llama a `cb` cuando el paso del color terminó (ya o más adelante). Devuelve cómo cancelar. */
export function onAccentStepDone(cb: () => void): () => void {
  if (accentStepDone) {
    cb();
    return () => {};
  }
  const handler = () => cb();
  window.addEventListener(ACCENT_STEP_EVENT, handler, { once: true });
  return () => window.removeEventListener(ACCENT_STEP_EVENT, handler);
}

/*
 * La presentación de bienvenida espera a que esta ayuda decida si sale
 * (con tope de tiempo por si la ayuda no llega a correr).
 */
let resolveDecision: (shown: boolean) => void = () => {};
const decision =
  typeof window === "undefined"
    ? Promise.resolve(false)
    : new Promise<boolean>((r) => (resolveDecision = r));

export function settleFirstProductsHelp(shown: boolean) {
  resolveDecision(shown);
}

export function waitFirstProductsHelp(timeoutMs: number): Promise<boolean> {
  return Promise.race([decision, new Promise<boolean>((r) => setTimeout(() => r(false), timeoutMs))]);
}
