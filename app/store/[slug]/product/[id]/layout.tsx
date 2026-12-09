import { Metadata } from 'next';
import {
  getStoreConfig,
  getStoreProduct,
  parseProductImages,
  calculateDiscountedPrice,
} from '@/lib/storefront-api';
import { formatCurrency } from '@/lib/utils';

interface ProductLayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string; id: string }>;
}

/**
 * Metadatos Open Graph del producto: al compartir el enlace por WhatsApp,
 * Facebook, etc. la vista previa muestra la foto, el nombre y el precio del
 * producto en vez de la imagen genérica de posib.dev (que hereda del layout raíz).
 */
export async function generateMetadata({ params }: ProductLayoutProps): Promise<Metadata> {
  const { slug, id } = await params;
  try {
    const [product, config] = await Promise.all([
      getStoreProduct(slug, id),
      getStoreConfig(slug).catch(() => null),
    ]);

    const storeName = config?.store_name || 'Tienda Online';
    const price = product.discount_percentage
      ? calculateDiscountedPrice(product.sale_price, product.discount_percentage)
      : product.sale_price;
    const title = `${product.name} — ${formatCurrency(price)}`;
    const description =
      product.description?.trim() || `Cómpralo en ${storeName}`;
    const image =
      parseProductImages(product.images)[0] ||
      (product as { image_url?: string | null }).image_url ||
      config?.store_logo_url ||
      undefined;
    const url = `https://posib.dev/store/${slug}/product/${id}`;
    const images = image ? [{ url: image, alt: product.name }] : undefined;

    return {
      title: `${product.name} | ${storeName}`,
      description,
      alternates: { canonical: url },
      openGraph: {
        type: 'website',
        locale: 'es_CO',
        url,
        siteName: storeName,
        title,
        description,
        images,
      },
      twitter: {
        card: image ? 'summary_large_image' : 'summary',
        title,
        description,
        images: image ? [image] : undefined,
      },
    };
  } catch {
    return {};
  }
}

export default function ProductLayout({ children }: ProductLayoutProps) {
  return children;
}
