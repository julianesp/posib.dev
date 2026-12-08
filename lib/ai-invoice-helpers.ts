// Lectura de facturas de compra (proveedor) con IA (Google Gemini, visión).
// Sigue el mismo patrón que lib/ai-insights-helpers.ts: misma key (del usuario o
// del sistema como fallback) y el modelo de lib/gemini-model.ts, que soporta imágenes.

import { fetchGemini } from './gemini-model';

const SYSTEM_GEMINI_API_KEY = process.env.GEMINI_API_KEY;

function resolveApiKey(userKey?: string): string {
  const key = userKey?.trim() || SYSTEM_GEMINI_API_KEY;
  if (!key) {
    throw new Error(
      'Necesitas configurar tu API Key de Gemini en Configuración → IA para usar esta función.',
    );
  }
  return key;
}

/** Una foto (hoja) de la factura, en base64 sin el prefijo data:. */
export interface InvoiceImage {
  base64: string;
  mimeType: string;
}

/** Máximo de fotos por factura (hojas). */
export const MAX_INVOICE_IMAGES = 6;

/** Un renglón de producto leído de la factura del proveedor. */
export interface ReadInvoiceItem {
  /** Nombre del producto tal como aparece en la factura. */
  name: string;
  /** Cantidad comprada (unidades; con decimales si es por kilo o libra). */
  quantity: number;
  /** Costo unitario (lo que pagó el tendero por unidad), en COP. */
  cost_price: number;
  /** Código de barras si la factura lo trae; opcional. */
  barcode?: string;
}

export interface ReadInvoiceResult {
  items: ReadInvoiceItem[];
  /** Nombre del proveedor si la IA lo detecta en la factura; opcional. */
  supplier_name?: string;
  /** Número de la factura (para avisar si se sube dos veces). */
  invoice_number?: string;
  /** Fecha de la factura, 'YYYY-MM-DD'. */
  invoice_date?: string;
  /** Total a pagar que dice la factura (con IVA, fletes y descuentos). */
  total?: number;
  /** Si la factura dice que es a crédito o de contado. */
  payment_terms?: 'contado' | 'credito';
  /** Días de plazo si la factura los trae ("crédito 15 días"). */
  credit_days?: number;
  /** Fecha de vencimiento si la factura la trae, 'YYYY-MM-DD'. */
  due_date?: string;
}

const isYmd = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/**
 * Envía las fotos de una factura de compra a Gemini (todas en una sola
 * consulta: son hojas de la misma factura) y devuelve los productos leídos
 * (nombre, cantidad, costo unitario) y los datos de la factura (número, fecha,
 * total y plazo). No inventa datos: si un campo no está claro, lo deja en 0 /
 * vacío para que el tendero lo corrija en la revisión.
 *
 * @param images      fotos de la factura, en orden (máx. MAX_INVOICE_IMAGES).
 * @param userApiKey  API key de Gemini del tendero (opcional).
 */
export async function readPurchaseInvoice(
  images: InvoiceImage[],
  userApiKey?: string,
): Promise<ReadInvoiceResult> {
  const apiKey = resolveApiKey(userApiKey);
  if (images.length === 0) throw new Error('Falta la foto de la factura');

  const varias = images.length > 1
    ? `Recibes ${images.length} fotos: son hojas de la MISMA factura, en orden. Junta los productos de todas las hojas en una sola lista y no repitas un renglón que aparezca en dos fotos (por ejemplo, si las fotos se solapan).`
    : 'Recibes una foto de la factura.';

  const prompt = `Eres un asistente que lee facturas de compra de proveedores de tiendas en Colombia.
${varias}
Extrae la lista de productos comprados y los datos de la factura.

Devuelve ÚNICAMENTE un objeto JSON válido (sin texto adicional, sin markdown, sin \`\`\`) con esta forma exacta:
{
  "supplier_name": "nombre del proveedor si aparece, si no cadena vacía",
  "invoice_number": "número de la factura o remisión si aparece, si no cadena vacía",
  "invoice_date": "fecha de la factura en formato AAAA-MM-DD, si no cadena vacía",
  "total": total a pagar de la factura en pesos (el valor final, con IVA y descuentos), o 0 si no aparece,
  "payment_terms": "credito" si dice crédito o plazo, "contado" si dice contado, si no cadena vacía,
  "credit_days": días de plazo si los dice (ej. "crédito 15 días" → 15), si no 0,
  "due_date": "fecha de vencimiento AAAA-MM-DD si aparece, si no cadena vacía",
  "items": [
    { "name": "nombre del producto", "quantity": número de unidades, "cost_price": costo unitario en pesos colombianos, "barcode": "código de barras si aparece, si no omitir" }
  ]
}

REGLAS IMPORTANTES:
- "cost_price" es el costo UNITARIO (precio por unidad), NO el total de la línea. Si la factura solo muestra el total de la línea, divídelo entre la cantidad.
- Los precios en pesos colombianos: quita puntos de miles y símbolos ($). Usa solo el número entero (ej. "12.500" → 12500).
- Si un dato no está claro o no aparece, usa 0 para números y omite el campo de texto. NO inventes valores.
- Ignora líneas que no sean productos (subtotales, IVA, totales, descuentos generales).
- Si no logras leer ningún producto, devuelve "items": [].`;

  let response: Response;
  try {
    response = await fetchGemini(apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: prompt },
              ...images.map((img) => ({ inline_data: { mime_type: img.mimeType, data: img.base64 } })),
            ],
          },
        ],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });
  } catch (error) {
    console.error('Error llamando a Gemini (factura):', error);
    throw new Error('No se pudo conectar con la IA. Intenta de nuevo.');
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    console.error('Gemini API error (factura):', {
      status: response.status,
      errorData,
    });
    if (response.status === 400 && errorData.error?.message?.includes('API key not valid')) {
      throw new Error(
        'La API Key de Gemini no es válida. Genera una nueva en https://aistudio.google.com/app/apikey',
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'API Key de Gemini inválida o sin permisos. Genera una nueva en https://aistudio.google.com/app/apikey',
      );
    }
    if (response.status === 429) {
      throw new Error('Límite de solicitudes alcanzado. Intenta nuevamente en unos minutos.');
    }
    throw new Error(`Error de la IA: ${response.statusText || 'desconocido'}`);
  }

  const data = await response.json();
  const text: string | undefined = (data.candidates?.[0]?.content?.parts as { text?: string }[] | undefined)
    ?.map((part) => part.text || '')
    .join('');
  if (!text) {
    console.error('Respuesta incompleta de Gemini (factura):', data);
    throw new Error('La IA no pudo leer la factura. Intenta con una foto más clara.');
  }

  // El modelo devuelve JSON (responseMimeType), pero por robustez limpiamos por
  // si viniera envuelto en ```json ... ```.
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();

  let parsed: ReadInvoiceResult;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    console.error('JSON inválido de Gemini (factura):', cleaned);
    throw new Error('La IA no devolvió un resultado legible. Intenta con otra foto.');
  }

  // Normalizar/sanear: números válidos, sin filas vacías.
  const items: ReadInvoiceItem[] = (Array.isArray(parsed.items) ? parsed.items : [])
    .map((it) => ({
      name: String(it?.name ?? '').trim(),
      // Hasta 3 decimales: kilos o libras (fruver).
      quantity: Number(it?.quantity) > 0 ? Math.round(Number(it.quantity) * 1000) / 1000 : 1,
      cost_price: Number(it?.cost_price) >= 0 ? Math.round(Number(it.cost_price)) : 0,
      barcode: it?.barcode ? String(it.barcode).trim() : undefined,
    }))
    .filter((it) => it.name.length > 0);

  const total = Math.round(Number(parsed.total));
  const creditDays = Math.round(Number(parsed.credit_days));
  return {
    items,
    supplier_name: parsed.supplier_name?.trim() || undefined,
    invoice_number: typeof parsed.invoice_number === 'string' ? parsed.invoice_number.trim() || undefined : undefined,
    invoice_date: isYmd(parsed.invoice_date) ? parsed.invoice_date : undefined,
    total: Number.isFinite(total) && total > 0 ? total : undefined,
    payment_terms: parsed.payment_terms === 'credito' || parsed.payment_terms === 'contado' ? parsed.payment_terms : undefined,
    credit_days: Number.isFinite(creditDays) && creditDays > 0 && creditDays <= 365 ? creditDays : undefined,
    due_date: isYmd(parsed.due_date) ? parsed.due_date : undefined,
  };
}
