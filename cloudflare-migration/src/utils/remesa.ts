/**
 * "Arma mi remesa con IA" de la tienda online.
 *
 * El cliente da un presupuesto y Gemini (con la key del tendero) elige
 * productos esenciales del catálogo en cantidades pequeñas y variadas. La IA
 * solo propone: aquí se validan ids, stock y precios con los datos reales y se
 * recorta lo que se pase del presupuesto, para que el total mostrado sea el
 * mismo que cobrará el pedido.
 */

export const REMESA_MIN_BUDGET = 10_000;
export const REMESA_MAX_BUDGET = 3_000_000;
/** Tope de productos que se le mandan a la IA (catálogos de ~2.000 productos). */
export const REMESA_MAX_CATALOG = 800;
const MAX_LINE_QUANTITY = 12;

export interface RemesaProductRow {
  id: string;
  name: string;
  sale_price: number;
  stock: number;
  images?: string | null;
  category_name?: string | null;
  discount_percentage?: number | null;
  sold_by_weight?: number | null;
  weight_unit?: string | null;
}

export interface RemesaLine {
  id: string;
  name: string;
  price: number;
  quantity: number;
  stock: number;
  images: string | null;
  discount_percentage: number;
  line_total: number;
  sold_by_weight: boolean;
  weight_unit: string | null;
}

/** Precio neto de una línea: el descuento se redondea igual que al crear el pedido. */
export function remesaLineTotal(price: number, quantity: number, discount?: number | null): number {
  const gross = price * quantity;
  const off = discount && discount > 0 ? Math.round((gross * discount) / 100) : 0;
  return gross - off;
}

/** Productos que pueden entrar: con precio, al menos 1 unidad y que quepan en el presupuesto. */
export function remesaCandidates(rows: RemesaProductRow[], budget: number): RemesaProductRow[] {
  return rows
    .filter((p) => Number(p.sale_price) > 0 && Number(p.stock) >= 1)
    .filter((p) => remesaLineTotal(Number(p.sale_price), 1, p.discount_percentage) <= budget)
    .slice(0, REMESA_MAX_CATALOG);
}

/**
 * Catálogo compacto para el prompt. Se usan números cortos (1, 2, 3…) en vez de
 * los ids reales: gasta menos tokens y la IA no puede inventar ids válidos.
 */
export function remesaCatalogText(candidates: RemesaProductRow[]): string {
  return candidates
    .map((p, i) => {
      const unit = p.sold_by_weight ? ` por ${p.weight_unit === 'lb' ? 'libra' : 'kilo'}` : '';
      const price = remesaLineTotal(Number(p.sale_price), 1, p.discount_percentage);
      const cat = p.category_name ? ` | ${p.category_name}` : '';
      return `${i + 1} | ${p.name}${cat} | $${price}${unit} | hay ${Math.floor(Number(p.stock))}`;
    })
    .join('\n');
}

export function remesaPrompt(budget: number, catalog: string, notes?: string): string {
  return `Eres el tendero de una tienda de barrio en Colombia. Un cliente quiere que le armes una remesa (mercado básico de la casa) con un presupuesto de $${budget} pesos colombianos.

Reglas:
- Prioriza productos ESENCIALES de la canasta familiar: arroz, aceite, azúcar o panela, sal, granos (fríjol, lenteja, arveja), pasta, huevos, café o chocolate, harina o arepas, leche, enlatados, papa/plátano/verduras, y aseo básico (jabón, papel higiénico, crema dental, detergente) si alcanza.
- Prefiere VARIEDAD: muchos productos distintos en cantidades pequeñas (1 o 2 de cada uno) en lugar de mucho de uno solo.
- Evita golosinas, licor, cigarrillos, gaseosas y snacks, salvo que sobre dinero después de cubrir lo esencial o el cliente lo pida.
- La suma (precio × cantidad) NO puede pasar de $${budget}. Intenta acercarte al presupuesto sin pasarte.
- No pidas más unidades de las que "hay".
- Usa solo productos de la lista, por su número.${notes ? `\n- Indicaciones del cliente (respétalas si se puede): ${notes}` : ''}

Productos disponibles (número | nombre | categoría | precio | existencias):
${catalog}

Responde SOLO con JSON: {"items":[{"n":<número>,"cantidad":<entero>}],"nota":"<una frase corta para el cliente sobre la remesa>"}`;
}

/** Saca el JSON de la respuesta de Gemini (a veces viene envuelto en ```json). */
export function parseRemesaJson(text: string): { items: { n: number; cantidad: number }[]; nota?: string } {
  const clean = text.replace(/```(?:json)?/gi, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return { items: [] };
  try {
    const parsed = JSON.parse(clean.slice(start, end + 1));
    const items = Array.isArray(parsed?.items) ? parsed.items : [];
    return {
      items: items
        .map((it: { n?: unknown; cantidad?: unknown }) => ({ n: Number(it?.n), cantidad: Number(it?.cantidad) }))
        .filter((it: { n: number; cantidad: number }) => Number.isFinite(it.n) && Number.isFinite(it.cantidad)),
      nota: typeof parsed?.nota === 'string' ? parsed.nota.slice(0, 300) : undefined,
    };
  } catch {
    return { items: [] };
  }
}

/**
 * Convierte la propuesta de la IA en líneas reales: ignora números que no
 * existen, junta repetidos, limita al stock y a MAX_LINE_QUANTITY, y si el total
 * se pasa del presupuesto quita unidades empezando por las líneas más caras.
 */
export function fitRemesa(
  proposal: { n: number; cantidad: number }[],
  candidates: RemesaProductRow[],
  budget: number,
): RemesaLine[] {
  const qty = new Map<number, number>();
  for (const { n, cantidad } of proposal) {
    const idx = Math.trunc(n) - 1;
    const q = Math.trunc(cantidad);
    if (idx < 0 || idx >= candidates.length || q < 1) continue;
    qty.set(idx, (qty.get(idx) ?? 0) + q);
  }

  const lines: RemesaLine[] = [];
  for (const [idx, q] of qty) {
    const p = candidates[idx];
    const quantity = Math.min(q, Math.floor(Number(p.stock)), MAX_LINE_QUANTITY);
    if (quantity < 1) continue;
    const price = Number(p.sale_price);
    const discount = Number(p.discount_percentage) || 0;
    lines.push({
      id: p.id,
      name: p.name,
      price,
      quantity,
      stock: Number(p.stock),
      images: p.images ?? null,
      discount_percentage: discount,
      line_total: remesaLineTotal(price, quantity, discount),
      sold_by_weight: Boolean(p.sold_by_weight),
      weight_unit: p.sold_by_weight ? p.weight_unit || 'kg' : null,
    });
  }

  let total = lines.reduce((s, l) => s + l.line_total, 0);
  while (total > budget && lines.length > 0) {
    // Primero bajar cantidades de lo que lleva más de 1; si todo va en 1,
    // quitar la línea más cara.
    const multi = lines.filter((l) => l.quantity > 1).sort((a, b) => b.price - a.price)[0];
    if (multi) {
      multi.quantity -= 1;
      multi.line_total = remesaLineTotal(multi.price, multi.quantity, multi.discount_percentage);
    } else {
      const priciest = lines.reduce((a, b) => (b.line_total > a.line_total ? b : a));
      lines.splice(lines.indexOf(priciest), 1);
    }
    total = lines.reduce((s, l) => s + l.line_total, 0);
  }

  return lines;
}

// Los modelos de lib/gemini-model.ts, pero con el lite primero: el cliente
// espera en la tienda y lite responde en ~7 s frente a ~20 s de 3.5-flash
// (medido 2026-12-07), con remesas igual de buenas.
const GEMINI_MODELS = ['gemini-flash-lite-latest', 'gemini-3.5-flash', 'gemini-3.8-flash'];
const RETRY_WITH_NEXT_MODEL = new Set([404, 429, 500, 503]);

export class RemesaAIError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

/** Llama a Gemini probando modelos en orden; devuelve el texto de la respuesta. */
export async function askGeminiForRemesa(apiKey: string, prompt: string, totalTimeoutMs = 45_000): Promise<string> {
  const deadline = Date.now() + totalTimeoutMs;
  let lastStatus = 0;
  for (const model of GEMINI_MODELS) {
    const remaining = deadline - Date.now();
    if (remaining <= 1000) break;
    let res: Response;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.4,
              // 'low' (no thinkingBudget: 0): lo aceptan todos los modelos de la lista.
              thinkingConfig: { thinkingLevel: 'low' },
            },
          }),
          signal: AbortSignal.timeout(Math.min(25_000, remaining)),
        },
      );
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'TimeoutError') continue;
      throw error;
    }
    if (res.ok) {
      const data = (await res.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      return data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    }
    lastStatus = res.status;
    if (!RETRY_WITH_NEXT_MODEL.has(res.status)) break;
  }
  if (lastStatus === 400 || lastStatus === 403) {
    throw new RemesaAIError('La IA de esta tienda no está disponible ahora.', 503);
  }
  throw new RemesaAIError('La IA está ocupada en este momento. Intenta de nuevo en unos segundos.', 503);
}
