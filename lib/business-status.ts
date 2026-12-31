/**
 * «Estado de tu negocio» del Panel de control. Las cifras y el semáforo se
 * calculan aquí, sin IA: siempre salen y no se equivocan. Gemini solo agrega
 * consejos encima (app/api/ai/estado-negocio) y puede fallar sin dañar nada.
 */
import { filterExpiringProducts } from './expiration-helpers';
import { saleHoldsStock } from './sale-status';
import { tracksInventory } from './types';
import type { Customer, Product, Sale } from './cloudflare-api';

const DIA = 86_400_000;

export interface DatosNegocio {
  /** Últimos 30 días. */
  vendido: number;
  ventas: number;
  /** % frente a los 30 días anteriores; null si la tienda aún no tiene 60 días de ventas. */
  cambio: number | null;
  diasSinVender: number | null;
  deudores: number;
  teDeben: number;
  agotados: number;
  porAcabarse: number;
  porVencer: number;
  masVendidos: { nombre: string; cantidad: number }[];
}

export type NivelNegocio = 'bien' | 'atento' | 'cuidado' | 'sin-ventas';

export interface EstadoNegocio {
  nivel: NivelNegocio;
  titulo: string;
  puntos: { texto: string; tono: 'bien' | 'ojo'; href: string }[];
}

export function datosNegocio(sales: Sale[], products: Product[], customers: Customer[], now = Date.now()): DatosNegocio {
  const validas = sales
    .filter((s) => s.created_at && saleHoldsStock(s))
    .map((s) => ({ s, t: new Date(s.created_at as string).getTime() }))
    .filter((v) => v.t <= now);
  const mes = validas.filter((v) => v.t > now - 30 * DIA);
  const antes = validas.filter((v) => v.t <= now - 30 * DIA && v.t > now - 60 * DIA);
  const suma = (l: typeof validas) => l.reduce((n, v) => n + (v.s.total || 0), 0);
  const vendido = suma(mes);
  const vendidoAntes = suma(antes);
  const primera = Math.min(...validas.map((v) => v.t));
  const ultima = Math.max(...validas.map((v) => v.t));

  const nombres = new Map(products.map((p) => [p.id, p.name]));
  const cantidades = new Map<string, number>();
  for (const { s } of mes) {
    for (const it of s.items ?? []) {
      const nombre = nombres.get(it.product_id);
      if (nombre) cantidades.set(nombre, (cantidades.get(nombre) ?? 0) + (it.quantity || 0));
    }
  }
  const conInventario = products.filter((p) => tracksInventory(p));
  const deudores = customers.filter((c) => (c.current_debt || 0) > 0);

  return {
    vendido,
    ventas: mes.length,
    cambio:
      vendidoAntes > 0 && primera <= now - 59 * DIA
        ? Math.round(((vendido - vendidoAntes) / vendidoAntes) * 100)
        : null,
    diasSinVender: validas.length ? Math.floor((now - ultima) / DIA) : null,
    deudores: deudores.length,
    teDeben: deudores.reduce((n, c) => n + (c.current_debt || 0), 0),
    agotados: conInventario.filter((p) => p.stock <= 0).length,
    porAcabarse: conInventario.filter((p) => p.stock > 0 && p.stock <= p.min_stock).length,
    porVencer: filterExpiringProducts(products).length,
    masVendidos: [...cantidades]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([nombre, cantidad]) => ({ nombre, cantidad: Math.round(cantidad * 100) / 100 })),
  };
}

const n = (cantidad: number, uno: string, varios: string) => `${cantidad} ${cantidad === 1 ? uno : varios}`;

export function estadoNegocio(d: DatosNegocio, pesos: (v: number) => string): EstadoNegocio {
  if (d.ventas === 0) {
    return {
      nivel: 'sin-ventas',
      titulo: 'No hay ventas en los últimos 30 días',
      puntos: [{ texto: 'Registra tus ventas en el Punto de Venta para ver cómo va tu negocio.', tono: 'ojo', href: '/dashboard/pos' }],
    };
  }
  const puntos: EstadoNegocio['puntos'] = [];
  let alertas = 0;
  const cambio = d.cambio;
  if (cambio !== null) {
    const baja = cambio <= -10;
    if (baja) alertas += cambio <= -30 ? 2 : 1;
    puntos.push({
      texto:
        Math.abs(cambio) < 3
          ? 'Vendes casi lo mismo que los 30 días anteriores.'
          : `Vendiste ${Math.abs(cambio)}% ${cambio > 0 ? 'más' : 'menos'} que los 30 días anteriores.`,
      tono: baja ? 'ojo' : 'bien',
      href: '/dashboard/sales',
    });
  }
  if (d.diasSinVender !== null && d.diasSinVender >= 3) {
    alertas += 1;
    puntos.push({ texto: `Llevas ${d.diasSinVender} días sin registrar ventas.`, tono: 'ojo', href: '/dashboard/pos' });
  }
  if (d.teDeben > 0) {
    // Pesa cuando lo fiado pasa de la cuarta parte de lo que se vende en un mes.
    const mucho = d.teDeben > d.vendido * 0.25;
    if (mucho) alertas += 1;
    puntos.push({
      texto: `${n(d.deudores, 'cliente te debe', 'clientes te deben')} ${pesos(d.teDeben)}.`,
      tono: mucho ? 'ojo' : 'bien',
      href: '/dashboard/debtors',
    });
  }
  if (d.agotados + d.porAcabarse > 0) {
    if (d.agotados > 0) alertas += 1;
    puntos.push({
      texto: [d.agotados && n(d.agotados, 'producto agotado', 'productos agotados'), d.porAcabarse && `${d.porAcabarse} por acabarse`]
        .filter(Boolean)
        .join(' y ') + '.',
      tono: 'ojo',
      href: '/dashboard/inventory',
    });
  }
  if (d.porVencer > 0) {
    alertas += 1;
    puntos.push({
      texto: `${n(d.porVencer, 'producto vencido o por vencer', 'productos vencidos o por vencer')}.`,
      tono: 'ojo',
      href: '/dashboard/offers',
    });
  }
  const nivel: NivelNegocio = alertas >= 3 ? 'cuidado' : alertas >= 1 ? 'atento' : 'bien';
  return {
    nivel,
    titulo: { bien: 'Tu negocio va bien', atento: 'Vas bien, pero hay cosas por revisar', cuidado: 'Tu negocio necesita atención' }[nivel],
    puntos,
  };
}

/** Solo cifras y nombres de productos: nada de clientes sale hacia la IA. */
export function limpiarDatos(raw: unknown): DatosNegocio | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const numONull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    vendido: num(r.vendido),
    ventas: num(r.ventas),
    cambio: numONull(r.cambio),
    diasSinVender: numONull(r.diasSinVender),
    deudores: num(r.deudores),
    teDeben: num(r.teDeben),
    agotados: num(r.agotados),
    porAcabarse: num(r.porAcabarse),
    porVencer: num(r.porVencer),
    masVendidos: (Array.isArray(r.masVendidos) ? r.masVendidos : []).slice(0, 3).map((p) => ({
      nombre: String(p?.nombre ?? '').replace(/[\n<>]/g, ' ').slice(0, 80),
      cantidad: num(p?.cantidad),
    })),
  };
}

export function promptConsejos(d: DatosNegocio): string {
  const pesos = (v: number) => `$${Math.round(v).toLocaleString('es-CO')}`;
  return `Eres consejero de tiendas de barrio en Colombia. Con estas cifras reales de una tienda (últimos 30 días),
dale al dueño 3 consejos concretos para esta semana.

- Vendido: ${pesos(d.vendido)} en ${d.ventas} ventas
- Frente a los 30 días anteriores: ${d.cambio === null ? 'sin datos para comparar' : `${d.cambio}%`}
- Días desde la última venta: ${d.diasSinVender ?? 'sin dato'}
- Fiado por cobrar: ${pesos(d.teDeben)} de ${d.deudores} clientes
- Productos agotados: ${d.agotados}. Por acabarse: ${d.porAcabarse}. Vencidos o por vencer: ${d.porVencer}
- Lo más vendido: ${d.masVendidos.map((p) => `${p.nombre} (${p.cantidad})`).join(', ') || 'sin dato'}

REGLAS:
- Usa solo estas cifras; no inventes datos, precios ni causas.
- Empieza por lo más urgente. Cada consejo: una sola frase, máximo 25 palabras, español sencillo, de "tú".

Devuelve ÚNICAMENTE un JSON: { "consejos": ["...", "...", "..."] }`;
}
