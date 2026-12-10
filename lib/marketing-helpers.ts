/**
 * Publicidad para el tendero: textos de anuncios y "clientes que no han vuelto".
 *
 * Todo se calcula en el navegador con datos que el sistema ya tiene (ventas,
 * clientes, productos y ofertas); no hay tablas nuevas ni llamadas al Worker.
 */

// ============================================
// Clientes que no han vuelto
// ============================================

export interface MarketingSaleItem {
  product_id: string;
  quantity: number;
}

export interface MarketingSale {
  customer_id?: string | null;
  total: number;
  status?: string;
  created_at: string;
  items?: MarketingSaleItem[];
}

export interface MarketingCustomer {
  id: string;
  name: string;
  phone?: string | null;
}

export interface LapsedCustomer<C extends MarketingCustomer = MarketingCustomer> {
  customer: C;
  /** Días distintos en que compró (varias ventas el mismo día cuentan una vez). */
  visits: number;
  lastPurchase: Date;
  daysSince: number;
  /** Cada cuántos días solía volver (promedio entre visitas). */
  avgGapDays: number;
  totalSpent: number;
  /** Producto que más veces compró, si se sabe. */
  favoriteProductId: string | null;
}

export interface LapsedOptions {
  /** Nunca se avisa antes de estos días sin venir (por defecto 14). */
  minDays?: number;
  /** Más allá de estos días se considera perdido y no se muestra (por defecto 180). */
  maxDays?: number;
  /** Visitas mínimas para considerar que era cliente habitual (por defecto 2). */
  minVisits?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Día calendario en Colombia (UTC-5) de una fecha, como 'YYYY-MM-DD'. */
function colombiaDay(date: Date): string {
  return new Date(date.getTime() - 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Clientes que compraban con frecuencia y llevan un tiempo sin venir.
 *
 * Un cliente aparece si tiene al menos `minVisits` días de compra y lleva sin
 * venir el doble de lo que solía tardar entre visitas (o `minDays`, lo que sea
 * mayor). Así al que venía cada 3 días se le extraña a las 2 semanas, y al que
 * venía cada mes, a los 2 meses. Ordenados por lo que han gastado (los que
 * más valen primero).
 */
export function findLapsedCustomers<C extends MarketingCustomer>(
  customers: C[],
  sales: MarketingSale[],
  now: Date = new Date(),
  options: LapsedOptions = {},
): LapsedCustomer<C>[] {
  const minDays = options.minDays ?? 14;
  const maxDays = options.maxDays ?? 180;
  const minVisits = options.minVisits ?? 2;

  type Acc = { days: Set<string>; last: Date; total: number; products: Map<string, number> };
  const byCustomer = new Map<string, Acc>();

  for (const sale of sales) {
    if (!sale.customer_id || sale.status === 'cancelada') continue;
    const date = new Date(sale.created_at);
    if (Number.isNaN(date.getTime()) || date.getTime() > now.getTime()) continue;

    let acc = byCustomer.get(sale.customer_id);
    if (!acc) {
      acc = { days: new Set(), last: date, total: 0, products: new Map() };
      byCustomer.set(sale.customer_id, acc);
    }
    acc.days.add(colombiaDay(date));
    if (date > acc.last) acc.last = date;
    acc.total += Number(sale.total) || 0;
    for (const item of sale.items ?? []) {
      if (!item.product_id) continue;
      acc.products.set(item.product_id, (acc.products.get(item.product_id) ?? 0) + 1);
    }
  }

  const result: LapsedCustomer<C>[] = [];
  for (const customer of customers) {
    const acc = byCustomer.get(customer.id);
    if (!acc || acc.days.size < minVisits) continue;

    const days = [...acc.days].sort();
    const first = new Date(`${days[0]}T12:00:00Z`).getTime();
    const lastDay = new Date(`${days[days.length - 1]}T12:00:00Z`).getTime();
    const avgGapDays = Math.max(1, Math.round((lastDay - first) / DAY_MS / (days.length - 1)));

    const daysSince = Math.floor(
      (new Date(`${colombiaDay(now)}T12:00:00Z`).getTime() - lastDay) / DAY_MS,
    );
    const threshold = Math.max(minDays, avgGapDays * 2);
    if (daysSince < threshold || daysSince > maxDays) continue;

    let favoriteProductId: string | null = null;
    let best = 0;
    for (const [productId, count] of acc.products) {
      if (count > best) {
        best = count;
        favoriteProductId = productId;
      }
    }

    result.push({
      customer,
      visits: days.length,
      lastPurchase: acc.last,
      daysSince,
      avgGapDays,
      totalSpent: acc.total,
      favoriteProductId,
    });
  }

  return result.sort((a, b) => b.totalSpent - a.totalSpent);
}

/** Primer nombre con mayúscula inicial ("MARÍA JOSÉ PÉREZ" → "María"). */
export function firstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? '';
  if (!first) return '';
  return first.charAt(0).toLocaleUpperCase('es-CO') + first.slice(1).toLocaleLowerCase('es-CO');
}

/**
 * Mensaje amable para un cliente que no ha vuelto. `{nombre}`, `{tienda}` y
 * `{producto}` se reemplazan en la plantilla del tendero; si no hay producto
 * favorito, la frase que lo menciona se quita.
 */
export const DEFAULT_COMEBACK_TEMPLATE =
  'Hola {nombre} 👋 Te extrañamos en {tienda}. [Ya tenemos {producto} como te gusta.] ¡Te esperamos! 😊';

export function buildComebackMessage(
  template: string,
  params: { customerName: string; storeName?: string | null; favoriteProduct?: string | null },
): string {
  const name = firstName(params.customerName) || 'vecino';
  const store = params.storeName?.trim() || 'la tienda';
  const product = params.favoriteProduct?.trim();

  // Los corchetes marcan la parte opcional que solo va si hay producto.
  let text = template.replace(/\[([^\]]*)\]/g, (_, inner: string) =>
    product ? inner : '',
  );
  text = text
    .replace(/\{nombre\}/g, name)
    .replace(/\{tienda\}/g, store)
    .replace(/\{producto\}/g, product ?? '');
  return text.replace(/[ \t]{2,}/g, ' ').replace(/ ([.,!?])/g, '$1').trim();
}

// ============================================
// Anuncios de productos
// ============================================

export interface AdProduct {
  name: string;
  price: number;
  /** Precio antes de la oferta; si no hay oferta, undefined. */
  oldPrice?: number;
  /** Unidad de venta para mostrar junto al precio ("kg", "lb"…). */
  unitLabel?: string;
}

export function formatCOP(value: number): string {
  return `$${Math.round(value).toLocaleString('es-CO')}`;
}

/** Precio de oferta: aplica el % o el monto de descuento, sin bajar de 0. */
export function offerPrice(
  salePrice: number,
  offer: { discount_percentage?: number | null; discount_amount?: number | null },
): number {
  const pct = Number(offer.discount_percentage) || 0;
  const amount = Number(offer.discount_amount) || 0;
  let price = salePrice;
  if (pct > 0) price = salePrice * (1 - pct / 100);
  else if (amount > 0) price = salePrice - amount;
  // Redondear a $50 hacia arriba, como se cobra en la tienda.
  return Math.max(0, Math.ceil(price / 50) * 50);
}

/** Varias formas de decir lo mismo, para que el tendero elija ("Otra idea"). */
export function buildAdMessages(params: {
  products: AdProduct[];
  storeName?: string | null;
  link?: string | null;
}): string[] {
  const { products, link } = params;
  const store = params.storeName?.trim() || 'la tienda';
  if (products.length === 0) return [];

  const priceText = (p: AdProduct) => {
    const unit = p.unitLabel ? ` el ${p.unitLabel}` : '';
    return p.oldPrice && p.oldPrice > p.price
      ? `${formatCOP(p.price)}${unit} (antes ${formatCOP(p.oldPrice)})`
      : `${formatCOP(p.price)}${unit}`;
  };
  const tail = link ? `\n\nPide aquí 👉 ${link}` : '\n\nEscríbenos o pasa por la tienda 🏪';
  const hasOffer = products.some((p) => p.oldPrice && p.oldPrice > p.price);

  if (products.length === 1) {
    const p = products[0];
    const messages = hasOffer
      ? [
          `🔥 ¡Oferta en ${store}! ${p.name} a ${priceText(p)}. Hasta agotar existencias.`,
          `¡Aprovecha! 🛒 Hoy ${p.name} a solo ${priceText(p)} en ${store}.`,
          `Vecino, llegó precio especial 🙌 ${p.name}: ${priceText(p)}. Te lo guardamos en ${store}.`,
        ]
      : [
          `✨ En ${store} ya tenemos ${p.name} a ${priceText(p)}.`,
          `¡Llegó! 🛒 ${p.name} a ${priceText(p)}. Te esperamos en ${store}.`,
          `Vecino, ¿ya lo probaste? ${p.name} a ${priceText(p)} en ${store} 😊`,
        ];
    return messages.map((m) => m + tail);
  }

  const list = products.map((p) => `• ${p.name}: ${priceText(p)}`).join('\n');
  const headers = hasOffer
    ? [`🔥 Ofertas de hoy en ${store}:`, `¡Aprovecha estos precios en ${store}! 🛒`, `Vecino, mira lo que tenemos en promoción 🙌`]
    : [`✨ Lo nuevo en ${store}:`, `¡Llegó mercancía a ${store}! 🛒`, `Vecino, esto ya está en ${store} 😊`];
  return headers.map((h) => `${h}\n\n${list}${tail}`);
}
