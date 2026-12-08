'use client';

import type { MouseEvent } from 'react';
import { Minus, Plus, ShoppingCart } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { parseProductImages, type StoreProduct } from '@/lib/storefront-api';
import { setCartQuantity } from '@/lib/storefront-cart';

interface AddToCartControlProps {
  slug: string;
  product: StoreProduct;
  /** Cuántos hay ya en el carrito (de useStoreCart). */
  quantity: number;
  /** Al agregar el primero (p. ej. la animación de "vuela al carrito"). */
  onFirstAdd?: (e: MouseEvent<HTMLButtonElement>) => void;
  size?: 'sm' | 'md';
  /** Tarjetas angostas: solo el número, sin "en el carrito". */
  compact?: boolean;
  className?: string;
}

/**
 * "Agregar" y, una vez en el carrito, − cantidad +. Va dentro de tarjetas que
 * son enlaces: por eso cada botón cancela la navegación.
 */
export function AddToCartControl({ slug, product, quantity, onFirstAdd, size = 'sm', compact = false, className }: AddToCartControlProps) {
  const max = Math.floor(product.stock);
  const item = {
    id: product.id,
    name: product.name,
    price: product.sale_price,
    stock: product.stock,
    image: parseProductImages(product.images)[0] || null,
    discount_percentage: product.discount_percentage || 0,
  };
  const height = size === 'md' ? 'h-12' : 'h-10';

  const change = (e: MouseEvent<HTMLButtonElement>, next: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (next > max) {
      toast.error('No hay más unidades disponibles de este producto');
      return;
    }
    if (quantity === 0 && next > 0) onFirstAdd?.(e);
    setCartQuantity(slug, item, next);
  };

  if (max < 1) return null;

  if (quantity === 0) {
    return (
      <button
        type="button"
        onClick={(e) => change(e, 1)}
        className={cn(
          'flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-hover',
          height,
          className,
        )}
      >
        <ShoppingCart className="h-4 w-4" />
        Agregar
      </button>
    );
  }

  return (
    <div
      className={cn('flex w-full items-center justify-between rounded-lg border-2 border-brand bg-white', height, className)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <button
        type="button"
        aria-label={quantity === 1 ? `Quitar ${product.name} del carrito` : `Quitar uno de ${product.name}`}
        onClick={(e) => change(e, quantity - 1)}
        className="flex h-full w-11 cursor-pointer items-center justify-center text-brand hover:bg-brand-light"
      >
        <Minus className="h-4 w-4" />
      </button>
      <span className="text-sm font-bold text-gray-900" aria-live="polite">
        {quantity}
        {/* En tarjetas angostas (2 columnas en celular) solo cabe el número. */}
        {!compact && <span className="hidden font-normal text-gray-500 sm:inline"> en el carrito</span>}
      </span>
      <button
        type="button"
        aria-label={`Agregar otro ${product.name}`}
        disabled={quantity >= max}
        onClick={(e) => change(e, quantity + 1)}
        className="flex h-full w-11 cursor-pointer items-center justify-center text-brand hover:bg-brand-light disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
