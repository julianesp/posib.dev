'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Package, RefreshCw, Search, Share2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import type { Category, Offer, Product } from '@/lib/cloudflare-api';
import { categoryInitials } from '@/lib/category-initials';
import { findAccent } from '@/lib/accent';
import { AD_SIZES, canvasToFile, renderAdImage, type AdFormat, type AdImageProduct } from '@/lib/share-image';
import { buildAdMessages, formatCOP, offerPrice } from '@/lib/marketing-helpers';
import { getExpirationInfo } from '@/lib/expiration-helpers';
import { isSoldByWeight, weightUnitOf } from '@/lib/weight';

const MAX_PRODUCTS = 4;
/** Productos que se muestran antes de "Ver más". */
const PAGE_SIZE = 12;

interface AdMakerProps {
  products: Product[];
  categories: Category[];
  offers: Offer[];
  storeName: string;
  accentId?: string | null;
  /** Enlace a la tienda online (null si no tiene tienda activa). */
  storeUrl: string | null;
  /** WhatsApp/teléfono de la tienda para el pie de la imagen si no hay tienda online. */
  contactPhone?: string | null;
}

/**
 * Foto principal del producto. El Worker manda `images` como lista (o, en
 * productos viejos, como texto JSON o una sola URL) y `main_image_index`
 * marca cuál es la principal; `image_url` es el campo antiguo.
 */
function productImage(p: Product): string | null {
  const raw = (p as Product & { images?: unknown; main_image_index?: number }).images;
  let list: unknown[] = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      list = Array.isArray(parsed) ? parsed : [raw];
    } catch {
      list = [raw];
    }
  }
  const urls = list.filter((u): u is string => typeof u === 'string' && u.startsWith('http'));
  const main = Number((p as Product & { main_image_index?: number }).main_image_index) || 0;
  return urls[main] ?? urls[0] ?? p.image_url ?? null;
}

export function AdMaker({ products, categories, offers, storeName, accentId, storeUrl, contactPhone }: AdMakerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [format, setFormat] = useState<AdFormat>('estado');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [messageIndex, setMessageIndex] = useState(0);
  // Texto escrito a mano por el tendero; null = usar la idea propuesta
  const [customMessage, setCustomMessage] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const [rendering, setRendering] = useState(false);
  const [sharing, setSharing] = useState(false);

  const accent = findAccent(accentId);

  // Oferta vigente de cada producto
  const offerByProduct = useMemo(() => {
    const map = new Map<string, Offer>();
    for (const o of offers) {
      if (Number(o.is_active) !== 1) continue;
      if (o.end_date && new Date(o.end_date).getTime() < now) continue;
      if (o.start_date && new Date(o.start_date).getTime() > now) continue;
      map.set(o.product_id, o);
    }
    return map;
  }, [offers, now]);

  const activeProducts = useMemo(
    () => products.filter((p) => p.is_active !== 0 && p.is_active !== false && p.sale_price > 0),
    [products],
  );

  // Un producto se sugiere primero si está en oferta o próximo a vencer
  const hintFor = (p: Product): { rank: number; text: string } => {
    const offer = offerByProduct.get(p.id);
    if (offer) {
      return { rank: 0, text: offer.discount_percentage ? `En oferta: ${offer.discount_percentage}% menos` : 'En oferta' };
    }
    const exp = getExpirationInfo(p);
    if (p.stock > 0 && exp.needsAttention && exp.severity !== 'expired') return { rank: 1, text: exp.label };
    return { rank: productImage(p) ? 2 : 3, text: formatCOP(p.sale_price) };
  };

  // Todos los productos de la tienda: primero los que conviene anunciar,
  // luego los que tienen foto (se ven mejor en la imagen) y el resto por nombre.
  const listed = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = activeProducts.filter(
      (p) =>
        (selectedCategory === 'all' || p.category_id === selectedCategory) &&
        (!q || p.name.toLowerCase().includes(q) || p.barcode === q),
    );
    return base
      .map((p) => ({ p, hint: hintFor(p) }))
      .sort((a, b) => a.hint.rank - b.hint.rank || a.p.name.localeCompare(b.p.name, 'es'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProducts, offerByProduct, query, selectedCategory]);

  // Iniciales de las categorías; las que no tienen productos se ven tenues
  const categoryChips = useMemo(() => {
    const initials = categoryInitials(categories.map((c) => c.name));
    const withProducts = new Set(activeProducts.map((p) => p.category_id));
    return categories.map((c, i) => ({ id: c.id, label: initials[i], name: c.name, empty: !withProducts.has(c.id) }));
  }, [categories, activeProducts]);

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const adProducts: (AdImageProduct & { id: string })[] = useMemo(
    () =>
      selected
        .map((id) => byId.get(id))
        .filter((p): p is Product => !!p)
        .map((p) => {
          const offer = offerByProduct.get(p.id);
          const price = offer ? offerPrice(p.sale_price, offer) : p.sale_price;
          return {
            id: p.id,
            name: p.name,
            price,
            oldPrice: offer && price < p.sale_price ? p.sale_price : undefined,
            unitLabel: isSoldByWeight(p) ? weightUnitOf(p) : undefined,
            imageUrl: productImage(p),
          };
        }),
    [selected, byId, offerByProduct],
  );

  // Un solo producto con tienda: enlace directo al producto (con su foto en la vista previa)
  const link = storeUrl
    ? adProducts.length === 1
      ? `${storeUrl}/product/${adProducts[0].id}`
      : storeUrl
    : null;

  const messages = useMemo(
    () => buildAdMessages({ products: adProducts, storeName, link }),
    [adProducts, storeName, link],
  );

  const message = customMessage ?? messages[messageIndex % Math.max(1, messages.length)] ?? '';

  const footer = storeUrl
    ? `Pide en ${storeUrl.replace(/^https?:\/\//, '')}`
    : contactPhone
      ? `Pide por WhatsApp: ${contactPhone}`
      : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || adProducts.length === 0) return;
    let cancelled = false;
    setRendering(true);
    const fontFamily = getComputedStyle(document.body).fontFamily;
    renderAdImage(canvas, {
      format,
      products: adProducts,
      storeName,
      brand: accent.light.brand,
      brandLight: accent.light.light,
      footer,
      fontFamily,
    }).finally(() => {
      if (!cancelled) setRendering(false);
    });
    return () => {
      cancelled = true;
    };
  }, [adProducts, format, storeName, accent.light.brand, accent.light.light, footer]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_PRODUCTS) {
        toast.info(`Máximo ${MAX_PRODUCTS} productos por anuncio`);
        return prev;
      }
      return [...prev, id];
    });
    // Al cambiar los productos se vuelve a proponer el texto
    setCustomMessage(null);
  };

  const fileName = `anuncio-${storeName.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}.png`;

  const getFile = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const file = await canvasToFile(canvas, fileName);
    if (!file) toast.error('No se pudo crear la imagen. Intenta quitar el producto que no muestra su foto.');
    return file;
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const file = await getFile();
      if (!file) return;
      if (navigator.canShare?.({ files: [file] })) {
        // El texto se copia también: WhatsApp no siempre lo pega junto a la imagen en el estado
        await navigator.clipboard?.writeText(message).catch(() => {});
        await navigator.share({ files: [file], text: message });
      } else {
        downloadFile(file);
        await navigator.clipboard?.writeText(message).catch(() => {});
        toast.success('Imagen descargada y texto copiado. Súbela a tu estado de WhatsApp.');
      }
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') {
        console.error('Error compartiendo anuncio:', error);
        toast.error('No se pudo compartir. Usa "Descargar imagen".');
      }
    } finally {
      setSharing(false);
    }
  };

  const downloadFile = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDownload = async () => {
    const file = await getFile();
    if (file) downloadFile(file);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success('Texto copiado');
    } catch {
      toast.error('No se pudo copiar el texto');
    }
  };

  // Función (no componente) para no remontar los botones en cada render
  const renderChip = (p: Product, hint?: string) => {
    const on = selected.includes(p.id);
    return (
      <button
        key={p.id}
        type="button"
        onClick={() => toggle(p.id)}
        aria-pressed={on}
        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
          on ? 'border-brand bg-brand-light' : 'border-gray-200 hover:bg-gray-50'
        }`}
      >
        <span
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
            on ? 'border-brand bg-brand text-white' : 'border-gray-300'
          }`}
        >
          {on && <Check className="h-3.5 w-3.5" />}
        </span>
        {productImage(p) ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={productImage(p)!} alt="" loading="lazy" className="h-9 w-9 shrink-0 rounded-md bg-white object-contain" />
        ) : (
          <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-gray-100 text-gray-400">
            <Package className="h-5 w-5" />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate font-medium">{p.name}</span>
          {hint && <span className="block text-xs text-gray-500">{hint}</span>}
        </span>
      </button>
    );
  };

  const size = AD_SIZES[format];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      {/* 1. Elegir productos */}
      <div className="space-y-5">
        <section className="space-y-2">
          <h2 className="font-semibold">1. ¿Qué quieres anunciar?</h2>
          <p className="text-sm text-gray-500">Elige de 1 a {MAX_PRODUCTS} productos.</p>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Buscar producto…"
              className="w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
          </div>
          {categories.length > 0 && (
            // Filtro por letra de categoría, igual que en el punto de venta
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {[{ id: 'all', label: 'Todos', name: 'Todas las categorías', empty: false }, ...categoryChips].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategory(c.id);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  title={c.empty ? `${c.name} (sin productos)` : c.name}
                  aria-label={c.name}
                  aria-pressed={selectedCategory === c.id}
                  className={`inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-2 text-xs font-semibold transition-colors md:text-sm ${
                    c.id === 'all' ? 'px-3' : ''
                  } ${
                    selectedCategory === c.id
                      ? 'bg-brand text-white'
                      : 'bg-gray-100 text-gray-900 hover:bg-brand hover:text-white'
                  } ${c.empty && selectedCategory !== c.id ? 'opacity-40' : ''}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}
          {listed.length === 0 ? (
            <p className="text-sm text-gray-500">
              {query.trim() ? 'No hay productos con ese nombre.' : 'Aún no tienes productos con precio para anunciar.'}
            </p>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                {listed.slice(0, visibleCount).map(({ p, hint }) => renderChip(p, hint.text))}
              </div>
              {listed.length > visibleCount && (
                <Button type="button" variant="outline" size="sm" onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}>
                  Ver más productos ({listed.length - visibleCount})
                </Button>
              )}
            </>
          )}
        </section>

        {selected.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-medium text-gray-700">Elegidos</h3>
            <div className="flex flex-wrap gap-2">
              {selected.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-gray-100 py-1 pl-3 pr-1 text-sm">
                  {byId.get(id)?.name}
                  <button type="button" onClick={() => toggle(id)} className="rounded-full p-1 hover:bg-gray-200" aria-label="Quitar">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          </section>
        )}

        {/* 3. Texto */}
        {selected.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">3. El mensaje</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setCustomMessage(null);
                  setMessageIndex((i) => i + 1);
                }}
              >
                <RefreshCw className="mr-1 h-4 w-4" /> Otra idea
              </Button>
            </div>
            <textarea
              value={message}
              onChange={(e) => {
                setCustomMessage(e.target.value);
              }}
              rows={6}
              className="w-full rounded-lg border border-gray-200 bg-white p-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand"
            />
            {!storeUrl && (
              <p className="text-xs text-gray-500">
                Con la Tienda Online activa, el mensaje lleva un enlace para que te pidan directo.
              </p>
            )}
          </section>
        )}
      </div>

      {/* 2. Vista previa y compartir */}
      <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">2. Tu anuncio</h2>
          <div className="inline-flex rounded-lg border border-gray-200 p-0.5 text-sm" role="group" aria-label="Formato">
            {(
              [
                ['estado', 'Estado'],
                ['post', 'Publicación'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFormat(id)}
                aria-pressed={format === id}
                className={`rounded-md px-3 py-1 ${format === id ? 'bg-brand text-white' : 'text-gray-600'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="relative mx-auto w-full overflow-hidden rounded-xl border border-gray-200 bg-gray-50"
          style={{ aspectRatio: `${size.width} / ${size.height}`, maxWidth: format === 'estado' ? 300 : 420 }}
        >
          {adProducts.length === 0 ? (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-gray-500">
              Elige un producto para ver tu anuncio
            </div>
          ) : (
            <canvas ref={canvasRef} className={`h-full w-full ${rendering ? 'opacity-60' : ''}`} />
          )}
        </div>

        {adProducts.length > 0 && (
          <>
            <Button onClick={handleShare} disabled={sharing || rendering} className="w-full bg-brand text-white hover:bg-brand-hover">
              <Share2 className="mr-2 h-4 w-4" />
              {sharing ? 'Preparando…' : 'Compartir'}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={handleDownload} disabled={rendering}>
                <Download className="mr-2 h-4 w-4" /> Imagen
              </Button>
              <Button variant="outline" onClick={handleCopy}>
                <Copy className="mr-2 h-4 w-4" /> Texto
              </Button>
            </div>
            <p className="text-xs text-gray-500">
              En el celular, toca <b>Compartir</b> → WhatsApp → <b>Mi estado</b> para que lo vean todos tus contactos.
              El texto queda copiado: pégalo si no aparece solo.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
