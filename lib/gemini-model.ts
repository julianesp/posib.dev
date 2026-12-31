// Modelos de Gemini para todas las funciones de IA (un solo lugar).
// - gemini-2.5-flash ya no se habilita para cuentas nuevas de Google AI Studio
//   (404 "no longer available to new users" con la key de un tendero nuevo).
// - Los modelos más nuevos (3.7/3.8, flash-latest) pasan días con 503 "high
//   demand"; gemini-3.5-flash y los lite responden. Por eso se prueban en orden
//   y, si uno está saturado o no existe para esa key, se pasa al siguiente.
// GEMINI_MODEL (env) pone un modelo de primero sin desplegar código.
export const GEMINI_MODELS = [
  ...(process.env.GEMINI_MODEL ? [process.env.GEMINI_MODEL] : []),
  'gemini-3.5-flash',
  'gemini-3.8-flash',
  'gemini-flash-lite-latest',
].filter((m, i, all) => all.indexOf(m) === i);

/** Respuestas en las que vale la pena probar con otro modelo. */
const RETRY_WITH_NEXT_MODEL = new Set([404, 429, 500, 503]);

// v1beta: es la que acepta responseMimeType (JSON mode).
function geminiUrl(model: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
}

export interface FetchGeminiOptions {
  /**
   * Tope por modelo. Saturado, un modelo a veces se queda colgado en lugar de
   * responder 503; sin tope, la función se pasa de su maxDuration y la
   * plataforma corta con 504. Al vencerse se prueba el siguiente modelo.
   */
  perModelTimeoutMs?: number;
  /** Tope total para todos los intentos (debe caber en el maxDuration de la ruta). */
  totalTimeoutMs?: number;
}

/** Ningún modelo respondió a tiempo: el llamador lo trata como "IA saturada". */
export class GeminiTimeoutError extends Error {
  constructor() {
    super('La IA está saturada en este momento. Intenta de nuevo en unos segundos.');
    this.name = 'GeminiTimeoutError';
  }
}

/**
 * POST a generateContent probando GEMINI_MODELS en orden. Devuelve la primera
 * respuesta OK, o la del último modelo si todos fallan (para que el llamador
 * muestre el error como antes). Los errores de red se propagan; si se pasan
 * los topes de `options`, lanza GeminiTimeoutError.
 */
export async function fetchGemini(
  apiKey: string,
  init: RequestInit,
  options: FetchGeminiOptions = {},
): Promise<Response> {
  const { perModelTimeoutMs, totalTimeoutMs } = options;
  const deadline = totalTimeoutMs ? Date.now() + totalTimeoutMs : Infinity;
  let response: Response | undefined;
  for (const model of GEMINI_MODELS) {
    const remaining = deadline - Date.now();
    if (remaining <= 1000) break;
    const limit = Math.min(perModelTimeoutMs ?? Infinity, remaining);
    try {
      response = await fetch(`${geminiUrl(model)}?key=${apiKey}`, {
        ...init,
        ...(Number.isFinite(limit) ? { signal: AbortSignal.timeout(limit) } : {}),
      });
    } catch (error) {
      // AbortSignal.timeout rechaza con un DOMException (no siempre instanceof Error).
      if ((error as { name?: string } | null)?.name === 'TimeoutError') {
        console.warn(`Gemini ${model} no respondió en ${Math.round(limit / 1000)} s; probando el siguiente modelo`);
        response = undefined;
        continue;
      }
      throw error;
    }
    if (response.ok || !RETRY_WITH_NEXT_MODEL.has(response.status)) return response;
    console.warn(`Gemini ${model} respondió ${response.status}; probando el siguiente modelo`);
  }
  if (!response) throw new GeminiTimeoutError();
  return response;
}

export interface FetchGeminiRapidoOptions {
  models: string[];
  /** Si un modelo no ha contestado en este tiempo, se lanza también el siguiente. */
  relevoMs: number;
  totalTimeoutMs: number;
}

/**
 * Para preguntas cortas en las que el tendero está esperando: no aguarda a que un
 * modelo lento falle para probar el siguiente, los pone a competir. Gana la primera
 * respuesta OK y se cancelan los demás. Una clave inválida (400/401/403) se
 * devuelve de una; si todos fallan, la última respuesta de error.
 */
export function fetchGeminiRapido(
  apiKey: string,
  init: RequestInit,
  { models, relevoMs, totalTimeoutMs }: FetchGeminiRapidoOptions,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const aborts: AbortController[] = [];
    let siguiente = 0;
    let activos = 0;
    let listo = false;
    let ultima: Response | undefined;
    let ultimoError: unknown;
    let relevo: ReturnType<typeof setTimeout> | undefined;

    const terminar = (fin: () => void, ganador?: AbortController) => {
      if (listo) return;
      listo = true;
      clearTimeout(relevo);
      clearTimeout(tope);
      aborts.forEach((a) => a !== ganador && a.abort());
      fin();
    };
    const tope = setTimeout(() => terminar(() => reject(new GeminiTimeoutError())), totalTimeoutMs);

    const lanzar = () => {
      clearTimeout(relevo);
      if (listo) return;
      if (siguiente >= models.length) {
        if (activos === 0) terminar(() => (ultima ? resolve(ultima) : reject(ultimoError)));
        return;
      }
      const model = models[siguiente++];
      const abort = new AbortController();
      aborts.push(abort);
      activos++;
      fetch(`${geminiUrl(model)}?key=${apiKey}`, { ...init, signal: abort.signal }).then(
        (res) => {
          activos--;
          if (res.ok || !RETRY_WITH_NEXT_MODEL.has(res.status)) return terminar(() => resolve(res), abort);
          if (!listo) console.warn(`Gemini ${model} respondió ${res.status}; probando el siguiente modelo`);
          ultima = res;
          lanzar();
        },
        (error) => {
          activos--;
          ultimoError = error;
          lanzar();
        },
      );
      relevo = setTimeout(lanzar, relevoMs);
    };
    lanzar();
  });
}
