/**
 * Carrito de la tienda pública (localStorage, sin autenticación).
 *
 * Única fuente del tipo de item y de la lectura/escritura del carrito.
 * Toda escritura dispara CART_UPDATED_EVENT para que el contador del navbar
 * se actualice en la misma pestaña (el evento nativo "storage" solo se
 * dispara en otras pestañas).
 */

import { useMemo, useSyncExternalStore } from 'react';

export interface StoreCartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  stock: number;
  image: string | null;
  discount_percentage?: number;
}

export const CART_UPDATED_EVENT = 'store-cart-updated';

const cartKey = (slug: string) => `cart_${slug}`;

export function readCart(slug: string): StoreCartItem[] {
  try {
    const saved = localStorage.getItem(cartKey(slug));
    const parsed = saved ? JSON.parse(saved) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCart(slug: string, cart: StoreCartItem[]): void {
  if (cart.length === 0) {
    localStorage.removeItem(cartKey(slug));
  } else {
    localStorage.setItem(cartKey(slug), JSON.stringify(cart));
  }
  window.dispatchEvent(new Event(CART_UPDATED_EVENT));
}

export function cartItemCount(cart: StoreCartItem[]): number {
  return cart.reduce((sum, item) => sum + item.quantity, 0);
}

/** Total del carrito con ofertas (mismo redondeo que el pedido en el servidor). */
export function cartTotal(cart: StoreCartItem[]): number {
  return cart.reduce((sum, item) => {
    const gross = item.price * item.quantity;
    const off = item.discount_percentage && item.discount_percentage > 0
      ? Math.round((gross * item.discount_percentage) / 100)
      : 0;
    return sum + gross - off;
  }, 0);
}

/**
 * Pone la cantidad de un producto en el carrito: 0 lo quita; nunca pasa del
 * stock (paquetes completos). Devuelve la cantidad que quedó.
 */
export function setCartQuantity(
  slug: string,
  product: Omit<StoreCartItem, 'quantity'>,
  quantity: number,
): number {
  const cart = readCart(slug);
  const max = Math.floor(product.stock);
  const qty = Math.max(0, Math.min(Math.floor(quantity), max));
  const index = cart.findIndex((item) => item.id === product.id);
  if (qty === 0) {
    if (index >= 0) cart.splice(index, 1);
  } else if (index >= 0) {
    cart[index] = { ...cart[index], ...product, quantity: qty };
  } else {
    cart.push({ ...product, quantity: qty });
  }
  writeCart(slug, cart);
  return qty;
}

function subscribeCart(onChange: () => void): () => void {
  window.addEventListener(CART_UPDATED_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CART_UPDATED_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

function cartSnapshot(slug: string): string {
  try {
    return localStorage.getItem(cartKey(slug)) || '';
  } catch {
    return '';
  }
}

/**
 * Carrito en vivo para componentes: se actualiza cuando cualquier parte de la
 * tienda (u otra pestaña) lo cambia. En el servidor devuelve el carrito vacío.
 */
export function useStoreCart(slug: string): StoreCartItem[] {
  const raw = useSyncExternalStore(subscribeCart, () => cartSnapshot(slug), () => '');
  return useMemo(() => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as StoreCartItem[]) : [];
    } catch {
      return [];
    }
  }, [raw]);
}

/**
 * Pedido recién creado que espera el pago por Nequi. Se guarda para que, si el
 * cliente recarga la página o vuelve más tarde, pueda seguir ingresando la
 * referencia de su pago (el carrito ya se vació al crear el pedido).
 */
export interface PendingOrder {
  orderNumber: string;
  token: string;
  total: number;
  shippingCost: number;
  storeWhatsApp: string;
  items: StoreCartItem[];
  customerName: string;
  customerPhone: string;
  deliveryMethod: 'pickup' | 'shipping';
  deliveryAddress: string;
  notes: string;
  paymentReference: string | null;
  createdAt: number;
}

const PENDING_ORDER_TTL_MS = 24 * 60 * 60 * 1000;

const pendingOrderKey = (slug: string) => `pending_order_${slug}`;

export function readPendingOrder(slug: string): PendingOrder | null {
  try {
    const saved = localStorage.getItem(pendingOrderKey(slug));
    if (!saved) return null;
    const parsed = JSON.parse(saved) as PendingOrder;
    if (
      !parsed?.orderNumber ||
      !parsed?.token ||
      Date.now() - parsed.createdAt > PENDING_ORDER_TTL_MS
    ) {
      localStorage.removeItem(pendingOrderKey(slug));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writePendingOrder(slug: string, order: PendingOrder): void {
  try {
    localStorage.setItem(pendingOrderKey(slug), JSON.stringify(order));
  } catch {
    // Sin localStorage la vista del pedido funciona igual hasta que se recargue.
  }
}

export function clearPendingOrder(slug: string): void {
  try {
    localStorage.removeItem(pendingOrderKey(slug));
  } catch {
    // Nada que limpiar.
  }
}
