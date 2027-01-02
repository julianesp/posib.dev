/**
 * Formas de entrega que ofrece una tienda online, según Configuración de la
 * tienda → Envío / Recogida. Misma regla que allowedDeliveryMethods() del
 * Worker (cloudflare-migration/src/routes/storefront.ts), que rechaza el pedido
 * si no se cumple:
 *  - Domicilio solo si el tendero lo activó (la columna nace en 0).
 *  - Recogida salvo que la apague.
 *  - Si apagó las dos, se permite recoger para no dejar la tienda sin pedidos.
 */
export function allowedDeliveryMethods(config: {
  store_shipping_enabled?: number | boolean | null;
  store_pickup_enabled?: number | boolean | null;
}): { shipping: boolean; pickup: boolean } {
  const shipping = Number(config.store_shipping_enabled) === 1;
  const pickup = config.store_pickup_enabled == null || Number(config.store_pickup_enabled) !== 0;
  return { shipping, pickup: pickup || !shipping };
}

/**
 * Envío por mototaxista: el tendero ya no crea zonas con precio (cada
 * mototaxista cobra distinto). El cliente deja su dirección y un teléfono para
 * que la tienda y el mototaxista lo llamen. Misma regla que el Worker
 * (shippingContactProblem en cloudflare-migration/src/routes/storefront.ts).
 */
export const MAX_DELIVERY_ADDRESS_LENGTH = 300;

/** Dirección en una sola línea, como la guarda el pedido. */
export function cleanDeliveryAddress(address: unknown): string {
  return String(address ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DELIVERY_ADDRESS_LENGTH);
}

/** Un teléfono al que se pueda llamar: entre 7 y 15 dígitos. */
export function isCallablePhone(phone: unknown): boolean {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/** Qué le falta a un pedido con envío para poder entregarlo (null = nada). */
export function shippingContactProblem(data: { address?: unknown; phone?: unknown }): string | null {
  if (!cleanDeliveryAddress(data.address)) return 'Escribe la dirección de entrega.';
  if (!isCallablePhone(data.phone)) return 'Escribe un número de teléfono válido para que te llamen al entregar.';
  return null;
}
