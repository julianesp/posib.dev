/** Herramientas que se cuentan en el panel «Lo que más usan» (superadmin). */
export const USAGE_EVENT = "posib-uso";

export type UsageTool =
  | "calculadora"
  | "con-cuanto-paga"
  | "camara"
  | "practica"
  | "ayuda"
  | "catalogo-pdf";

/** Avisa que se abrió una herramienta; lo envía UsageTracker si está montado. */
export function recordTool(tool: UsageTool) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(USAGE_EVENT, { detail: `tool:${tool}` }));
}
