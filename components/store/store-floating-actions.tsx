'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShoppingCart } from 'lucide-react';
import { cn, formatCurrency } from '@/lib/utils';
import { buildWhatsAppLink } from '@/lib/whatsapp';
import { cartItemCount, cartTotal, useStoreCart } from '@/lib/storefront-cart';

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.25-.46-2.38-1.47-.88-.79-1.47-1.76-1.64-2.05-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35zM12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.31l-.34-.2-3.57.94.95-3.48-.22-.36a9.43 9.43 0 0 1-1.44-5.03c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.99 6.67 2.77a9.37 9.37 0 0 1 2.76 6.68c0 5.21-4.24 9.43-9.45 9.43zm8.04-17.47A11.3 11.3 0 0 0 12.04.7C5.78.7.68 5.8.68 12.06c0 2 .52 3.96 1.52 5.68L.6 23.6l6-1.57a11.33 11.33 0 0 0 5.43 1.38h.01c6.26 0 11.36-5.1 11.36-11.36 0-3.03-1.18-5.89-3.32-8.03z" />
    </svg>
  );
}

/**
 * Acciones flotantes de la tienda:
 * - Celular: barra fija abajo con "Ver carrito · total" cuando hay productos.
 * - Botón pequeño de WhatsApp en la esquina para escribirle a la tienda.
 * No salen en el carrito ni en el pago (allí ya está el resumen).
 */
export function StoreFloatingActions({
  slug,
  storeName,
  whatsapp,
}: {
  slug: string;
  storeName?: string;
  whatsapp?: string;
}) {
  const pathname = usePathname() || '';
  const cart = useStoreCart(slug);
  const count = cartItemCount(cart);
  const onCheckoutFlow = /\/(cart|checkout|payment-confirmation)(\/|$)/.test(pathname);
  const showBar = count > 0 && !onCheckoutFlow;

  const waLink = whatsapp
    ? buildWhatsAppLink(whatsapp, `Hola${storeName ? ` ${storeName}` : ''}, vi su tienda en línea y quiero hacer una pregunta.`)
    : null;

  return (
    <>
      {/* Espacio para que la barra no tape el final de la página. */}
      {showBar && <div className="h-20 md:hidden" aria-hidden="true" />}

      {waLink && !onCheckoutFlow && (
        <a
          href={waLink}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Escribir a la tienda por WhatsApp"
          title="Escribir por WhatsApp"
          className={cn(
            'fixed right-4 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-brand text-white shadow-lg transition-colors hover:bg-brand-hover',
            showBar ? 'bottom-24 md:bottom-5' : 'bottom-5',
          )}
        >
          <WhatsAppIcon className="h-6 w-6" />
        </a>
      )}

      {showBar && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 p-3 backdrop-blur md:hidden">
          <Link
            href={`/store/${slug}/cart`}
            className="flex h-12 items-center justify-between rounded-xl bg-brand px-4 font-semibold text-white"
          >
            <span className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5" />
              Ver carrito
              <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs">
                {count} {count === 1 ? 'producto' : 'productos'}
              </span>
            </span>
            <span>{formatCurrency(cartTotal(cart))}</span>
          </Link>
        </div>
      )}
    </>
  );
}
