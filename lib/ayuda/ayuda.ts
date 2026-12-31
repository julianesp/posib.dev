/**
 * Ayudas para tenderos: búsqueda en las guías de docs/ayuda y puntos de la app
 * donde se ofrecen. Los textos salen de lib/ayuda/guias.generated.json (generado
 * con scripts/gen-ayuda.mjs), que se carga aparte porque pesa: usar loadGuias().
 */

export interface Pedazo {
  titulo: string;
  texto: string;
  /** true = pregunta frecuente; false = "Cómo hacer X". */
  faq: boolean;
}

export interface GuiaAyuda {
  tema: string;
  titulo: string;
  menu: string;
  quien: string;
  requiere: string;
  pedazos: Pedazo[];
}

export interface Resultado extends Pedazo {
  tema: string;
  guia: string;
}

export const loadGuias = (): Promise<GuiaAyuda[]> =>
  import('./guias.generated.json').then((m) => (m.default ?? m) as GuiaAyuda[]);

/** Pantalla → guía. Gana la ruta más larga que coincida. */
const TEMA_POR_RUTA: Record<string, string> = {
  '/dashboard': 'panel-de-control',
  '/dashboard/pos': 'punto-de-venta',
  '/dashboard/sales': 'ventas',
  '/dashboard/sales/caja': 'cierre-de-caja',
  '/dashboard/sales/import': 'importar-ventas',
  '/dashboard/products': 'productos',
  '/dashboard/products/import': 'importar-productos',
  '/dashboard/inventory': 'inventario',
  '/dashboard/offers': 'productos',
  '/dashboard/customers': 'clientes',
  '/dashboard/debtors': 'deudores',
  '/dashboard/payables': 'por-pagar',
  '/dashboard/suppliers': 'por-pagar',
  '/dashboard/rentabilidad': 'rentabilidad',
  '/dashboard/purchase-stats': 'rentabilidad',
  '/dashboard/store-config': 'tienda-online',
  '/dashboard/web-orders': 'pedidos-web',
  '/dashboard/vender-mas': 'publicidad',
  '/dashboard/email-settings': 'email-marketing-e-ia',
  '/dashboard/analytics': 'email-marketing-e-ia',
  '/dashboard/config': 'configuracion',
  '/dashboard/team': 'equipo-y-autorizaciones',
  '/dashboard/autorizaciones': 'equipo-y-autorizaciones',
  '/dashboard/subscription': 'suscripcion',
};

export function temaDeRuta(pathname: string | null | undefined): string {
  const match = Object.keys(TEMA_POR_RUTA)
    .filter((r) => pathname === r || pathname?.startsWith(`${r}/`))
    .sort((a, b) => b.length - a.length)[0];
  return TEMA_POR_RUTA[match ?? '/dashboard'];
}

/**
 * Ventanas donde más dudas salen, con las preguntas que se muestran primero. Los
 * títulos deben ser idénticos a los de la guía (lo revisa lib/__tests__/ayuda.test.ts).
 */
export const PUNTOS = {
  anular: {
    tema: 'ventas',
    preguntas: ['¿Cuál es la diferencia entre anular y eliminar?', 'Mi cajero no puede anular una venta, ¿qué hago?'],
  },
  anularFiada: {
    tema: 'ventas',
    preguntas: ['¿Si anulo una venta fiada, se borra la deuda del cliente?', '¿Cuál es la diferencia entre anular y eliminar?'],
  },
  abrirCaja: {
    tema: 'cierre-de-caja',
    preguntas: ['¿Tengo que abrir la caja para poder vender?', 'Tengo dos computadores, ¿cada uno abre su caja?'],
  },
  movimientoCaja: {
    tema: 'cierre-de-caja',
    preguntas: [
      'Pagué al proveedor con plata de la caja y ahora me salen faltantes.',
      'Mi empleado anotó mal una salida, ¿puede borrarla?',
    ],
  },
  cerrarCaja: {
    tema: 'cierre-de-caja',
    preguntas: [
      '¿Por qué el cuadre no cuenta lo que me pagaron por Nequi?',
      'Pagué al proveedor con plata de la caja y ahora me salen faltantes.',
      'Ya cerré la caja y me equivoqué en lo contado, ¿lo puedo corregir?',
    ],
  },
  abono: {
    tema: 'deudores',
    preguntas: ['¿Puedo registrar un abono más grande que lo que debe?', '¿Los abonos en efectivo cuentan en el cuadre de caja?'],
  },
  ajustarStock: {
    tema: 'inventario',
    preguntas: ['¿Cuál es la diferencia entre Ajustar y registrar merma?', '¿Cada venta descuenta del inventario?'],
  },
  confirmarPedido: {
    tema: 'pedidos-web',
    preguntas: ['¿Puedo confirmar un pedido web sin referencia de Nequi?', '¿Qué pasa si no tengo stock suficiente al confirmar?'],
  },
  anotarDeuda: {
    tema: 'por-pagar',
    preguntas: ['Anoté una deuda a mano, ¿se suma al inventario?', '¿Me avisan cuando se vence un pago a proveedor?'],
  },
  pagarProveedor: {
    tema: 'por-pagar',
    preguntas: ['Pagué en efectivo pero no salió de la caja, ¿por qué?', '¿Puedo pagar más de lo que debo a un proveedor?'],
  },
  importarProductos: {
    tema: 'importar-productos',
    preguntas: [
      'Me sale "No se encontraron las columnas del nombre y el código (o el precio)". ¿Qué hago?',
      '¿Si importo el mismo archivo dos veces se duplican los productos?',
      '¿Al actualizar productos con la importación se cambian mis cantidades?',
    ],
  },
  importarVentas: {
    tema: 'importar-ventas',
    preguntas: [
      'Me sale "No se reconoció el formato del archivo de Siigo", ¿qué hago?',
      '¿Importar ventas de Siigo me descuenta el inventario?',
    ],
  },
} as const satisfies Record<string, { tema: string; preguntas: readonly string[] }>;

export type PuntoAyuda = keyof typeof PUNTOS;

// ---------------------------------------------------------------------------
// Búsqueda (sin IA ni internet)
// ---------------------------------------------------------------------------

const VACIAS = new Set(
  ('a al algo como con cual cuando de del desde donde el ella en es esa ese eso esta este esto hace hacer hacen hago ' +
    'hay la las le lo los me mi mis muy no o para pero por porque puede puedo que quiero se si sin sobre su sus te ' +
    'tengo tiene tu un una uno y ya posib').split(' ')
);

export const normalizar = (t: string): string =>
  t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim();

/** Raíz aproximada: "abonos"→"abon", "anular"/"anulo"/"anulada"→"anul". */
const raiz = (w: string): string =>
  w.length <= 4 ? w : w.replace(/(aciones|acion|andolo|ando|iendo|adas|ados|ada|ado|arla|arlo|idas|idos|ida|ido|ar|er|ir|es|as|os|a|e|o|s)$/, '');

const palabras = (t: string): string[] =>
  normalizar(t).split(' ').filter((w) => w.length > 1 && !VACIAS.has(w)).map(raiz);

/**
 * Pedazos de las guías que mejor responden la pregunta. Pesan más el título, las
 * palabras poco comunes y la pantalla donde está el tendero (`tema`).
 */
export function buscarAyuda(guias: GuiaAyuda[], pregunta: string, tema?: string, max = 6): Resultado[] {
  const q = [...new Set(palabras(pregunta))];
  if (q.length === 0) return [];
  const docs = guias.flatMap((g) =>
    g.pedazos.map((p) => ({
      p,
      g,
      titulo: new Set(palabras(p.titulo)),
      texto: new Set(palabras(p.texto)),
    }))
  );
  const peso = new Map(
    q.map((w) => {
      const n = docs.filter((d) => d.titulo.has(w) || d.texto.has(w)).length;
      return [w, n ? Math.log(1 + docs.length / n) : 0];
    })
  );
  return docs
    .map((d) => {
      let score = 0;
      for (const w of q) score += (peso.get(w) ?? 0) * (d.titulo.has(w) ? 3 : d.texto.has(w) ? 1 : 0);
      if (score > 0 && d.g.tema === tema) score *= 1.3;
      return { d, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ d }) => ({ ...d.p, tema: d.g.tema, guia: d.g.titulo }));
}

/**
 * ¿Pregunta quién le debe, y no cómo se hace? ("tengo clientes que me han fiado?",
 * "cuánto me deben"). Se contesta con los datos de la tienda, sin IA.
 */
export function preguntaPorDeudores(pregunta: string): boolean {
  const t = normalizar(pregunta);
  return (
    /\b(quien|quienes|cuant[oa]s?|cual|cuales|tengo|hay|clientes?)\b/.test(t) &&
    /\b(fiad[oa]s?|fiaron|fie|deben?|debiendo|deudor(es)?|deudas?)\b/.test(t) &&
    !/\b(como|puedo|debo|proveedor(es)?|si|anul\w*|borr\w*|elimin\w*|por que|porque)\b/.test(t)
  );
}

/** Primero las preguntas del punto, luego las demás de su guía. */
export function preguntasDe(guias: GuiaAyuda[], tema: string, primero: readonly string[] = []): Resultado[] {
  const g = guias.find((x) => x.tema === tema);
  if (!g) return [];
  const orden = (p: Pedazo) => {
    const i = primero.indexOf(p.titulo);
    return i >= 0 ? i : p.faq ? 100 : 200;
  };
  return [...g.pedazos].sort((a, b) => orden(a) - orden(b)).map((p) => ({ ...p, tema: g.tema, guia: g.titulo }));
}

// ---------------------------------------------------------------------------
// Ayudas dentro de una ventana de SweetAlert (HTML)
// ---------------------------------------------------------------------------

const esc = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const textoHtml = (t: string) =>
  esc(t).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n+/g, '<br>');

/**
 * Preguntas desplegables para el `html` de un Swal, y un botón que cierra la
 * ventana (como Cancelar) y abre el panel de ayuda: lo atiende AyudaProvider.
 * Si las guías no cargan devuelve '': la ventana sale igual, sin ayudas.
 */
export async function ayudaHtml(punto: PuntoAyuda): Promise<string> {
  try {
    const { tema, preguntas } = PUNTOS[punto];
    const guia = (await loadGuias()).find((g) => g.tema === tema);
    const items = preguntas
      .map((t) => guia?.pedazos.find((p) => p.titulo === t))
      .filter((p): p is Pedazo => !!p)
      .map(
        (p) =>
          `<details class="border-b border-gray-200 py-2"><summary class="cursor-pointer text-sm font-medium text-gray-900">${esc(p.titulo)}</summary><p class="mt-1 text-sm text-gray-600">${textoHtml(p.texto)}</p></details>`
      )
      .join('');
    return `<div class="mt-4 text-left"><p class="text-sm font-semibold text-brand">¿Tienes dudas?</p>${items}<button type="button" data-ayuda-punto="${punto}" class="mt-2 min-h-[40px] text-sm font-medium text-brand underline">Salir y ver más ayudas</button></div>`;
  } catch {
    return '';
  }
}
