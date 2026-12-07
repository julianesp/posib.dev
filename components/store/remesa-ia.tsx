'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { Loader2, Sparkles, ShoppingCart, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatCurrency } from '@/lib/utils';
import { parseProductImages, requestRemesa, type RemesaResult } from '@/lib/storefront-api';
import { readCart, writeCart } from '@/lib/storefront-cart';

const QUICK_BUDGETS = [30_000, 50_000, 100_000, 200_000];

const onlyDigits = (v: string) => v.replace(/\D/g, '').slice(0, 7);
const formatTyped = (digits: string) =>
  digits ? Number(digits).toLocaleString('es-CO') : '';

interface RemesaIAProps {
  slug: string;
  primaryColor: string;
}

/**
 * "Arma mi remesa con IA": el cliente dice cuánto quiere gastar y la IA de la
 * tienda (Gemini del tendero) propone productos esenciales en cantidades
 * pequeñas. El cliente revisa la lista y la pasa al carrito.
 */
export function RemesaIA({ slug, primaryColor }: RemesaIAProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [budget, setBudget] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RemesaResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const build = async () => {
    const value = Number(budget);
    if (!value || value < 10_000) {
      setError('Escribe un valor de al menos $10.000.');
      return;
    }
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await requestRemesa(slug, value, notes.trim() || undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo armar la remesa.');
    } finally {
      setLoading(false);
    }
  };

  const addAllToCart = () => {
    if (!result) return;
    const cart = readCart(slug);
    let skipped = 0;
    for (const item of result.items) {
      const existing = cart.find((c) => c.id === item.id);
      if (existing) {
        const quantity = Math.min(existing.quantity + item.quantity, item.stock);
        if (quantity === existing.quantity) skipped += 1;
        existing.quantity = quantity;
      } else {
        cart.push({
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          stock: item.stock,
          image: parseProductImages(item.images ?? undefined)[0] || null,
          discount_percentage: item.discount_percentage || 0,
        });
      }
    }
    writeCart(slug, cart);
    setOpen(false);
    toast.success(
      skipped > 0
        ? 'Remesa agregada. Algunos productos ya estaban en el carrito al máximo disponible.'
        : 'Remesa agregada al carrito',
      { action: { label: 'Ver carrito', onClick: () => router.push(`/store/${slug}/cart`) } },
    );
  };

  const unitLabel = (item: RemesaResult['items'][number]) =>
    item.sold_by_weight ? (item.weight_unit === 'lb' ? 'lb' : 'kg') : 'und';

  return (
    <>
      <div className="mb-6 flex flex-col gap-3 rounded-xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0" style={{ color: primaryColor }} />
          <div>
            <p className="font-semibold text-gray-900">¿Cuánto quieres gastar en tu remesa?</p>
            <p className="text-sm text-gray-600">
              Dinos el valor y te armamos el mercado con lo esencial.
            </p>
          </div>
        </div>
        <Button
          className="h-11 shrink-0 text-white hover:opacity-90"
          style={{ backgroundColor: primaryColor }}
          onClick={() => setOpen(true)}
        >
          Armar mi remesa
        </Button>
      </div>

      <Dialog open={open} onOpenChange={(v) => !loading && setOpen(v)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-gray-900">Arma tu remesa</DialogTitle>
            <DialogDescription>
              Escoge productos esenciales de esta tienda por el valor que quieras. Revisas la
              lista antes de pasarla al carrito.
            </DialogDescription>
          </DialogHeader>

          {!result && (
            <div className="space-y-4">
              <div>
                <label htmlFor="remesa-valor" className="mb-1 block text-sm font-medium text-gray-800">
                  ¿Cuánto quieres gastar?
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">$</span>
                  <Input
                    id="remesa-valor"
                    inputMode="numeric"
                    placeholder="50.000"
                    value={formatTyped(budget)}
                    onChange={(e) => setBudget(onlyDigits(e.target.value))}
                    onKeyDown={(e) => e.key === 'Enter' && !loading && build()}
                    className="h-12 pl-7 text-lg text-gray-900"
                    disabled={loading}
                  />
                </div>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {QUICK_BUDGETS.map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={loading}
                      onClick={() => setBudget(String(v))}
                      className="rounded-lg border px-1 py-2 text-sm text-gray-800 hover:bg-gray-50"
                      style={Number(budget) === v ? { borderColor: primaryColor, color: primaryColor } : undefined}
                    >
                      {v >= 1000 ? `${v / 1000}K` : v}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="remesa-notas" className="mb-1 block text-sm font-medium text-gray-800">
                  ¿Algo que debamos saber? <span className="font-normal text-gray-500">(opcional)</span>
                </label>
                <Input
                  id="remesa-notas"
                  placeholder="Ej: somos 4, sin carne de cerdo, incluir aseo"
                  value={notes}
                  maxLength={200}
                  onChange={(e) => setNotes(e.target.value)}
                  className="text-gray-900"
                  disabled={loading}
                />
              </div>

              {error && <p className="text-sm text-red-600">{error}</p>}

              <Button
                className="h-12 w-full text-base text-white hover:opacity-90"
                style={{ backgroundColor: primaryColor }}
                onClick={build}
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Armando tu remesa…
                  </>
                ) : (
                  'Armar remesa'
                )}
              </Button>
            </div>
          )}

          {result && (
            <div className="space-y-4">
              {result.note && <p className="text-sm text-gray-700">{result.note}</p>}

              <ul className="divide-y rounded-lg border">
                {result.items.map((item) => {
                  const img = parseProductImages(item.images ?? undefined)[0];
                  return (
                    <li key={item.id} className="flex items-center gap-3 p-3">
                      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded bg-gray-100">
                        {img && <Image src={img} alt="" fill sizes="40px" className="object-cover" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-gray-900">{item.name}</p>
                        <p className="text-xs text-gray-500">
                          {item.quantity} {unitLabel(item)} × {formatCurrency(item.price)}
                          {item.discount_percentage > 0 && ` (−${item.discount_percentage}%)`}
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold text-gray-900">
                        {formatCurrency(item.line_total)}
                      </p>
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-baseline justify-between">
                <span className="text-gray-700">Total ({result.items.length} productos)</span>
                <span className="text-xl font-bold text-gray-900">{formatCurrency(result.total)}</span>
              </div>
              {result.budget - result.total > 0 && (
                <p className="-mt-2 text-right text-xs text-gray-500">
                  Te sobran {formatCurrency(result.budget - result.total)} de {formatCurrency(result.budget)}
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" className="h-12 text-gray-800" onClick={() => setResult(null)}>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  Cambiar
                </Button>
                <Button
                  className="h-12 text-white hover:opacity-90"
                  style={{ backgroundColor: primaryColor }}
                  onClick={addAllToCart}
                >
                  <ShoppingCart className="mr-2 h-4 w-4" />
                  Al carrito
                </Button>
              </div>
              <p className="text-center text-xs text-gray-500">
                En el carrito puedes quitar o cambiar cantidades antes de pedir.
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
