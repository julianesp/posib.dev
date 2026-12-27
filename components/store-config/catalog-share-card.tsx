'use client';

import { useEffect, useState } from 'react';
import { BookOpen, Download, Loader2, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  getStoreCategories,
  getStoreConfig,
  getStoreProducts,
  type StoreCategory,
} from '@/lib/storefront-api';

const ALL = '__todas__';

interface CatalogShareCardProps {
  storeSlug: string;
  storeName: string;
}

/**
 * «Compartir catálogo»: el tendero elige una categoría (o todo) y genera un
 * PDF tipo libro con fotos, precios y casillas de Cantidad/Total para que el
 * cliente arme su pedido. Se comparte como archivo por WhatsApp (en el
 * celular) o se descarga (en el computador).
 *
 * Usa los datos públicos de la tienda online: mismos productos (con
 * existencias) y mismos precios online que ve el cliente.
 */
export function CatalogShareCard({ storeSlug, storeName }: CatalogShareCardProps) {
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [selected, setSelected] = useState<string>(ALL);
  const [loadingCategories, setLoadingCategories] = useState(true);
  const [busy, setBusy] = useState<null | 'share' | 'download'>(null);
  const [progress, setProgress] = useState<string>('');
  // PDF ya generado para la selección actual. Si el celular no deja compartir
  // tras la espera (la «activación» del toque caduca en pocos segundos), el
  // siguiente toque lo envía al instante sin volver a generarlo.
  const [ready, setReady] = useState<{ key: string; file: File } | null>(null);

  useEffect(() => {
    let cancelled = false;
    getStoreCategories(storeSlug)
      .then((data) => {
        if (!cancelled) setCategories(data.filter((c) => c.product_count > 0));
      })
      .catch((err) => {
        console.error('Error cargando categorías:', err);
        if (!cancelled) setCategories([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingCategories(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storeSlug]);

  const selectedCategory = categories.find((c) => c.id === selected);
  const subtitle = selectedCategory ? selectedCategory.name : 'Catálogo completo';

  const buildPdf = async () => {
    setProgress('Cargando productos…');
    const [config, products] = await Promise.all([
      getStoreConfig(storeSlug),
      getStoreProducts(storeSlug, selectedCategory?.id),
    ]);
    if (products.length === 0) {
      throw new Error('Esta categoría no tiene productos con existencias.');
    }
    const { generateCatalogPdf } = await import('@/lib/catalog-pdf');
    const result = await generateCatalogPdf({
      config: { ...config, store_name: config.store_name || storeName },
      slug: storeSlug,
      categories: selectedCategory ? [selectedCategory] : categories,
      products,
      subtitle,
      onProgress: (done, total) => setProgress(`Cargando fotos ${done} de ${total}…`),
    });
    setProgress('');
    return result;
  };

  const downloadBlob = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const shareMessage = () => {
    const what = selectedCategory ? `de *${selectedCategory.name}*` : 'de productos';
    return (
      `🛒 Te comparto nuestro catálogo ${what} de ${storeName}.\n` +
      `Marca la cantidad que quieres en cada producto y envíanos una foto de la hoja «Mi pedido».\n` +
      `También puedes pedir en línea: https://posib.dev/store/${storeSlug}`
    );
  };

  const shareFile = async (file: File) => {
    try {
      await navigator.share({ files: [file], title: file.name, text: shareMessage() });
      toast.success('Catálogo listo para enviar');
      return true;
    } catch (err) {
      const name = (err as Error)?.name;
      // El usuario cerró el menú de compartir: no es un error.
      if (name === 'AbortError') return true;
      if (name === 'NotAllowedError') return false;
      throw err;
    }
  };

  const handleShare = async () => {
    // Segundo toque: el PDF ya está hecho, se comparte al instante.
    if (ready && ready.key === selected) {
      try {
        await shareFile(ready.file);
      } catch (err) {
        console.error('Error compartiendo catálogo:', err);
        toast.error('No se pudo compartir el catálogo');
      }
      return;
    }

    setBusy('share');
    try {
      const { blob, fileName } = await buildPdf();
      const file = new File([blob], fileName, { type: 'application/pdf' });

      // Celular: compartir el PDF como archivo (WhatsApp, Telegram, correo…).
      if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
        setReady({ key: selected, file });
        const shared = await shareFile(file);
        if (!shared) toast.info('Catálogo listo. Toca «Enviar catálogo» para compartirlo.');
        return;
      }

      // Computador: se descarga el PDF y se abre WhatsApp con el mensaje,
      // para adjuntar el archivo descargado.
      downloadBlob(blob, fileName);
      window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage())}`, '_blank', 'noopener');
      toast.success('PDF descargado. Adjúntalo en el chat de WhatsApp que se abrió.', { duration: 7000 });
    } catch (err) {
      console.error('Error compartiendo catálogo:', err);
      toast.error(err instanceof Error ? err.message : 'No se pudo crear el catálogo');
    } finally {
      setBusy(null);
      setProgress('');
    }
  };

  const handleDownload = async () => {
    setBusy('download');
    try {
      const { blob, fileName, pages, products } = await buildPdf();
      downloadBlob(blob, fileName);
      toast.success(`Catálogo descargado: ${products} productos en ${pages} páginas`);
    } catch (err) {
      console.error('Error generando catálogo:', err);
      toast.error(err instanceof Error ? err.message : 'No se pudo crear el catálogo');
    } finally {
      setBusy(null);
      setProgress('');
    }
  };

  const totalProducts = selectedCategory
    ? selectedCategory.product_count
    : categories.reduce((n, c) => n + c.product_count, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-brand" />
          Compartir catálogo
        </CardTitle>
        <CardDescription>
          Crea un catálogo en PDF, como un libro, con fotos y precios. Tus clientes marcan la
          cantidad de cada producto y te envían su pedido.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <label className="text-sm font-medium">¿Qué quieres compartir?</label>
          <Select value={selected} onValueChange={setSelected} disabled={loadingCategories || busy !== null}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={loadingCategories ? 'Cargando categorías…' : 'Elige una categoría'} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todo el catálogo</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} ({c.product_count})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!loadingCategories && (
            <p className="text-xs text-gray-500">
              {totalProducts > 0
                ? `Solo se incluyen productos con existencias, con el precio de la tienda online.`
                : 'Tu tienda online todavía no tiene productos con existencias.'}
            </p>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" onClick={handleShare} disabled={busy !== null || loadingCategories} className="gap-2">
            {busy === 'share' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
            {ready && ready.key === selected ? 'Enviar catálogo' : 'Compartir por WhatsApp'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleDownload}
            disabled={busy !== null || loadingCategories}
            className="gap-2"
          >
            {busy === 'download' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Descargar PDF
          </Button>
        </div>
        {progress && <p className="text-center text-sm text-gray-600">{progress}</p>}
      </CardContent>
    </Card>
  );
}
